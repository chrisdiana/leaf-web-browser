#pragma once
#include <stdbool.h>
typedef struct { int x, y, width, height; } BrowserLayout;
typedef struct { int x, width; } BrowserSpan;
BrowserLayout browser_layout(int width, int height, bool round);
bool browser_layout_local(BrowserLayout layout, int x, int y, int *local_x, int *local_y);
BrowserSpan browser_round_span(int diameter, int y, int height, int margin);
bool browser_round_contains(int diameter, int x, int y);
