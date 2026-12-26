#pragma once
#include <stdbool.h>
typedef struct { int x, y, width, height; } BrowserLayout;
BrowserLayout browser_layout(int width, int height, bool round);
bool browser_layout_local(BrowserLayout layout, int x, int y, int *local_x, int *local_y);
