#pragma once
#include <stdbool.h>
#include <stdint.h>
typedef enum {
  GESTURE_NONE,
  GESTURE_TAP,
  GESTURE_HOLD,
  GESTURE_UP,
  GESTURE_DOWN,
  GESTURE_LEFT,
  GESTURE_RIGHT
} GestureAction;
typedef struct {
  bool active, dragged;
  int x, y, last_x, last_y, width, height;
  uint32_t started;
} Gesture;
void gesture_cancel(Gesture *g);
void gesture_begin(Gesture *g, int x, int y, int width, int height,
                   uint32_t now, bool blocked);
void gesture_move(Gesture *g, int x, int y);
GestureAction gesture_end(Gesture *g, int x, int y, uint32_t now);
