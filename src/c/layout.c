#include "layout.h"

BrowserLayout browser_layout(int width, int height, bool round) {
  if (!round) return (BrowserLayout){0, 0, width, height};
  // An inscribed square keeps every screen, including the keyboard and image
  // captions, within the circle. 0.7 leaves a small margin inside 1/sqrt(2).
  int side = (width < height ? width : height) * 7 / 10;
  return (BrowserLayout){(width - side) / 2, (height - side) / 2, side, side};
}

bool browser_layout_local(BrowserLayout layout, int x, int y, int *local_x, int *local_y) {
  *local_x = x - layout.x;
  *local_y = y - layout.y;
  return *local_x >= 0 && *local_y >= 0 && *local_x < layout.width && *local_y < layout.height;
}
