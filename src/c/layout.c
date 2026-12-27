#include "layout.h"
#include <stdint.h>

BrowserLayout browser_layout(int width, int height, bool round) {
  (void)round;
  return (BrowserLayout){0, 0, width, height};
}

bool browser_round_contains(int diameter, int x, int y) {
  if (diameter < 1 || x < 0 || y < 0 || x >= diameter || y >= diameter) return false;
  int64_t dx = 2 * (int64_t)x - (diameter - 1);
  int64_t dy = 2 * (int64_t)y - (diameter - 1);
  return dx * dx + dy * dy <= (int64_t)diameter * diameter;
}

BrowserSpan browser_round_span(int diameter, int y, int height, int margin) {
  if (diameter < 1 || height < 1 || y < 0 || y >= diameter || height > diameter - y || margin < 0)
    return (BrowserSpan){0, 0};
  int64_t a = 2 * (int64_t)y - (diameter - 1);
  int64_t b = 2 * (int64_t)(y + height - 1) - (diameter - 1);
  if (a < 0) a = -a;
  if (b < 0) b = -b;
  int64_t dy = a > b ? a : b;
  int64_t limit = (int64_t)diameter * diameter - dy * dy;
  int half = 0;
  while ((int64_t)(half + 1) * (half + 1) <= limit) half++;
  int left = (diameter - 1 - half + 1) / 2 + margin;
  int right = (diameter - 1 + half) / 2 - margin;
  return right < left ? (BrowserSpan){0, 0} : (BrowserSpan){left, right - left + 1};
}

bool browser_layout_local(BrowserLayout layout, int x, int y, int *local_x, int *local_y) {
  *local_x = x - layout.x;
  *local_y = y - layout.y;
  return *local_x >= 0 && *local_y >= 0 && *local_x < layout.width && *local_y < layout.height;
}
