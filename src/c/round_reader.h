#pragma once
#include "reader.h"
#include <stdbool.h>

#define ROUND_VIEW_ROWS 24
// Coordinates use the body layer's origin; source offsets refer to Reader.text.
// Image rows can start above the body when a partially scrolled image is shown.
typedef struct { int start, end, x, y, width, height, image_index; } RoundRow;
typedef struct { RoundRow rows[ROUND_VIEW_ROWS]; int count; bool at_end; int end_offset; } RoundView;

void round_view_layout(RoundView *view, const Reader *reader, int scroll, int diameter,
                       int top, int height, int line_height, ReaderMeasure measure, void *context,
                       const ReaderImage *images, int count);
int round_view_hit(const RoundView *view, const Reader *reader, int x, int y,
                   ReaderMeasure measure, void *context);
