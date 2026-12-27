#include "round_reader.h"
#include "layout.h"
#include <string.h>

static int image_for_offset(const ReaderImage *images, int count, int offset, int length) {
  for (int i = 0; i < count; i++)
    if (images[i].rows && images[i].start <= offset && offset < images[i].end && images[i].end <= length)
      return i;
  return -1;
}

static int next_image(const ReaderImage *images, int count, int offset, int end) {
  for (int i = 0; i < count; i++)
    if (images[i].rows && images[i].start > offset && images[i].start < end) end = images[i].start;
  return end;
}

static int wrap_end(const char *text, int start, int limit, int width,
                    ReaderMeasure measure, void *context) {
  int end = start, space = start;
  char candidate[64];
  while (end < limit && text[end] != '\n' && end - start < 63) {
    int n = end - start + 1;
    memcpy(candidate, text + start, (size_t)n); candidate[n] = 0;
    if (n > 1 && measure(candidate, context) > width) break;
    if (text[end] == ' ') space = end;
    end++;
  }
  if (end < limit && text[end] == '\n') end++;
  else if (end < limit && text[end] == ' ') end++;
  else if (end < limit && space > start) end = space + 1;
  return end > start ? end : start + 1;
}

void round_view_layout(RoundView *view, const Reader *reader, int scroll, int diameter,
                       int top, int height, int line_height, ReaderMeasure measure, void *context,
                       const ReaderImage *images, int count) {
  memset(view, 0, sizeof(*view));
  if (!reader || !measure || line_height < 1 || diameter < 1 || height < 1 ||
      top < 0 || top >= diameter || height > diameter - top || count < 0 || count > READER_IMAGES ||
      (count && !images)) return;
  int length = (int)strlen(reader->text);
  if (scroll < 0) scroll = 0;
  if (reader->lines && scroll >= reader->lines) scroll = reader->lines - 1;
  int pos = reader->lines ? reader->starts[scroll] : 0, y = 0;
  if (pos > length) pos = length;
  view->end_offset = pos;
  int initial_image = count ? reader_image_at_line(images, count, scroll) : -1;
  while (pos < length && y < height && view->count < ROUND_VIEW_ROWS) {
    int index = image_for_offset(images, count, pos, length);
    if (index >= 0) {
      const ReaderImage *image = &images[index];
      int phase = view->count == 0 && index == initial_image ? scroll - image->line : 0;
      int image_height = image->rows * line_height;
      int image_y = y - phase * line_height;
      view->rows[view->count++] = (RoundRow){image->start, image->end, 0, image_y,
                                           diameter, image_height, index};
      y = image_y + image_height; pos = image->end; view->end_offset = pos;
      if (y > height) return; // Even a final image is not fully seen when clipped.
      continue;
    }
    if (line_height + 3 > height - y) break;
    BrowserSpan span = browser_round_span(diameter, top + y, line_height + 3, 6);
    if (span.width < 1) break;
    int limit = next_image(images, count, pos, length);
    int end = wrap_end(reader->text, pos, limit, span.width, measure, context);
    view->rows[view->count++] = (RoundRow){pos, end, span.x, y, span.width, line_height, -1};
    pos = end; y += line_height; view->end_offset = pos;
  }
  view->at_end = pos >= length;
}

int round_view_hit(const RoundView *view, const Reader *reader, int x, int y,
                   ReaderMeasure measure, void *context) {
  if (!view || !reader || !measure || x < 0 || y < 0) return -1;
  for (int row_index = 0; row_index < view->count; row_index++) {
    const RoundRow *row = &view->rows[row_index];
    if (y < row->y || y >= row->y + row->height) continue;
    if (row->image_index >= 0 || x < row->x || x >= row->x + row->width) return -1;
    int end = row->end;
    while (end > row->start && (reader->text[end - 1] == '\n' || reader->text[end - 1] == ' ')) end--;
    char prefix[64];
    for (int at = row->start; at < end && at - row->start < 63; at++) {
      int n = at - row->start + 1;
      memcpy(prefix, reader->text + row->start, (size_t)n); prefix[n] = 0;
      if (x - row->x < measure(prefix, context)) return at;
    }
    return -1;
  }
  return -1;
}
