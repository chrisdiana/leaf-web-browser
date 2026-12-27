#include "../src/c/round_reader.h"
#include "../src/c/layout.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static int measure(const char *text, void *context) {
  (void)context;
  int width = 0;
  for (; *text; text++) width += *text == 'W' ? 10 : *text == 'i' ? 3 : 6;
  return width;
}
static void layout(RoundView *view, Reader *reader, int scroll, const ReaderImage *images, int count) {
  round_view_layout(view, reader, scroll, 260, 24, 220, 17, measure, NULL, images, count);
}
static void check_text(const RoundView *view, const Reader *reader) {
  for (int i = 0; i < view->count; i++) {
    const RoundRow *row = &view->rows[i];
    assert(row->image_index == -1);
    assert(row->start >= 0 && row->end <= (int)strlen(reader->text) && row->end > row->start);
    assert(browser_round_contains(260, row->x, 24 + row->y));
    assert(browser_round_contains(260, row->x + row->width - 1, 24 + row->y + 19));
    if (i) assert(row->start == view->rows[i - 1].end);
    assert(round_view_hit(view, reader, row->x - 1, row->y, measure, NULL) == -1);
    if (reader->text[row->start] != '\n')
      assert(round_view_hit(view, reader, row->x, row->y, measure, NULL) == row->start);
  }
}
static int font_measure(const char *text, void *context) {
  int height = *(int *)context;
  return measure(text, NULL) * height / 17;
}
static void terminal_scroll_checks(void) {
  const int heights[] = {17, 22, 30};
  const int bodies[] = {192, 156}; // Actual reading and review bodies below y=52.
  for (int font = 0; font < 3; font++) {
    int line_height = heights[font];
    for (int body = 0; body < 2; body++) {
      Reader reader = {0}; RoundView view;
      for (int i = 0; i < 45; i++) strcat(reader.text, "Wide WWW and tiny iii words travel. ");
      strcat(reader.text, "Final round text.");
      int width = browser_round_span(260, 52, line_height + 3, 6).width;
      reader_wrap_pixels(&reader, width, font_measure, &line_height);
      for (int step = 1; step <= 3; step += 2) {
        int scroll = 0, guard = 0;
        for (;;) {
          round_view_layout(&view, &reader, scroll, 260, 52, bodies[body], line_height,
                            font_measure, &line_height, NULL, 0);
          assert(view.count > 0);
          for (int i = 0; i < view.count; i++) {
            const RoundRow *row = &view.rows[i];
            assert(row->y + line_height + 3 <= bodies[body]);
            assert(browser_round_contains(260, row->x, 52 + row->y));
            assert(browser_round_contains(260, row->x + row->width - 1,
                                          52 + row->y + line_height + 2));
          }
          if (view.at_end) break;
          int next = scroll + step;
          if (next >= reader.lines) next = reader.lines - 1;
          assert(next > scroll && reader.starts[next] <= view.end_offset);
          scroll = next;
          assert(++guard < reader.lines);
        }
        assert(view.end_offset == (int)strlen(reader.text));
        const RoundRow *last = &view.rows[view.count - 1];
        assert(last->end == (int)strlen(reader.text));
        assert(strstr(reader.text + last->start, "text.") != NULL);
      }
      // The final canonical image must remain scrollable while its bottom is clipped.
      strcpy(reader.text, "Before\n[Image 1]\n");
      reader_wrap_pixels(&reader, width, font_measure, &line_height);
      ReaderImage image = {.start = 7, .end = 17, .id = 0};
      assert(reader_layout_images(&reader, &image, 1, 255, line_height));
      bool reached = false;
      for (int scroll = 0; scroll < reader.lines; scroll++) {
        round_view_layout(&view, &reader, scroll, 260, 52, bodies[body], line_height,
                          font_measure, &line_height, &image, 1);
        if (view.at_end) { reached = true; break; }
        assert(view.rows[view.count - 1].y + view.rows[view.count - 1].height > bodies[body]);
      }
      assert(reached);
    }
  }
}
int main(void) {
  Reader reader = {0}; RoundView view;
  for (int i = 0; i < 60; i++) strcat(reader.text, "Wide WWW and tiny iii words travel. ");
  int top_width = browser_round_span(260, 24, 20, 6).width;
  reader_wrap_pixels(&reader, top_width, measure, NULL);
  layout(&view, &reader, 0, NULL, 0);
  assert(view.count > 6 && view.count <= ROUND_VIEW_ROWS && !view.at_end);
  check_text(&view, &reader);
  assert(view.rows[0].end == reader.starts[1]);
  assert(view.rows[5].width > view.rows[0].width);
  int source = view.rows[2].start;
  assert(round_view_hit(&view, &reader, view.rows[2].x + 1, view.rows[2].y + 1, measure, NULL) == source);
  layout(&view, &reader, 1, NULL, 0);
  assert(view.rows[0].start == reader.starts[1]); check_text(&view, &reader);
  strcpy(reader.text, "Wi\n\nlast"); reader_wrap_pixels(&reader, top_width, measure, NULL);
  layout(&view, &reader, 0, NULL, 0); assert(view.at_end && view.count == 3);
  assert(round_view_hit(&view, &reader, view.rows[0].x + 9, 0, measure, NULL) == 0);
  assert(round_view_hit(&view, &reader, view.rows[0].x + 10, 0, measure, NULL) == 1);
  assert(round_view_hit(&view, &reader, view.rows[0].x + 13, 0, measure, NULL) == -1);
  assert(round_view_hit(&view, &reader, view.rows[1].x, 17, measure, NULL) == -1);
  memset(reader.text, 'x', TEXT_CAP - 1); reader.text[TEXT_CAP - 1] = 0;
  reader_wrap_pixels(&reader, top_width, measure, NULL); layout(&view, &reader, 0, NULL, 0);
  check_text(&view, &reader);
  for (int i = 0; i < view.count; i++) assert(view.rows[i].end - view.rows[i].start <= 63);
  strcpy(reader.text, "Before\n[Image 1]\nAfter\n"); reader_wrap_pixels(&reader, top_width, measure, NULL);
  ReaderImage image = {.start = 7, .end = 17, .id = 0};
  assert(reader_layout_images(&reader, &image, 1, 136, 17));
  layout(&view, &reader, 0, &image, 1);
  assert(view.count == 3 && view.rows[1].image_index == 0 && view.at_end);
  assert(view.rows[0].end == 7 && view.rows[2].start == 17);
  assert(round_view_hit(&view, &reader, 130, view.rows[1].y + 30, measure, NULL) == -1);
  layout(&view, &reader, image.line + 3, &image, 1);
  assert(view.rows[0].image_index == 0 && view.rows[0].y == -51 && view.rows[0].height == 136);
  assert(view.rows[1].start == 17 && view.at_end);
  strcpy(reader.text, "Before\n[Image 1]\n"); reader_wrap_pixels(&reader, top_width, measure, NULL);
  image = (ReaderImage){.start = 7, .end = 17, .id = 0};
  assert(reader_layout_images(&reader, &image, 1, 255, 17));
  layout(&view, &reader, 0, &image, 1); assert(!view.at_end);
  layout(&view, &reader, image.line + 4, &image, 1); assert(view.at_end);
  terminal_scroll_checks();
  puts("PASS circular text reflow, proportional hit offsets, source continuity and image phases");
}
