#include "gesture.h"
#include <stdlib.h>
#include <string.h>
void gesture_cancel(Gesture *g) { memset(g, 0, sizeof(*g)); }
void gesture_begin(Gesture *g, int x, int y, int w, int h, uint32_t now,
                   bool blocked) {
  gesture_cancel(g);
  if (blocked || x < 0 || y < 0 || x >= w || y >= h)
    return;
  *g = (Gesture){.active = true,
                 .x = x,
                 .y = y,
                 .last_x = x,
                 .last_y = y,
                 .width = w,
                 .height = h,
                 .started = now};
}
void gesture_move(Gesture *g, int x, int y) {
  if (!g->active)
    return;
  g->last_x = x;
  g->last_y = y;
  if (abs(x - g->x) > 8 || abs(y - g->y) > 8)
    g->dragged = true;
}
GestureAction gesture_end(Gesture *g, int x, int y, uint32_t now) {
  if (!g->active)
    return GESTURE_NONE;
  gesture_move(g, x, y);
  g->active = false;
  if (x < 0 || y < 0 || x >= g->width || y >= g->height)
    return GESTURE_NONE;
  int dx = x - g->x, dy = y - g->y;
  if (!g->dragged)
    return now - g->started >= 600 ? GESTURE_HOLD : GESTURE_TAP;
  if (abs(dx) < 20 && abs(dy) < 20)
    return GESTURE_NONE;
  if (abs(dy) >= abs(dx))
    return dy < 0 ? GESTURE_UP : GESTURE_DOWN;
  return dx < 0 ? GESTURE_LEFT : GESTURE_RIGHT;
}
