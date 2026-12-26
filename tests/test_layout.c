#include "../src/c/layout.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
  BrowserLayout rect = browser_layout(200, 228, false);
  assert(rect.x == 0 && rect.y == 0 && rect.width == 200 && rect.height == 228);
  BrowserLayout round = browser_layout(260, 260, true);
  assert(round.x == 39 && round.y == 39 && round.width == 182 && round.height == 182);
  // Check the full viewport, not only text baselines: keyboard, image slots,
  // menu highlights and footer controls must all fit inside the circular panel.
  for (int x = round.x; x <= round.x + round.width; x++)
    for (int y = round.y; y <= round.y + round.height; y++)
      assert((x - 130) * (x - 130) + (y - 130) * (y - 130) < 130 * 130);
  int x, y;
  assert(browser_layout_local(round, 39, 39, &x, &y) && x == 0 && y == 0);
  assert(browser_layout_local(round, 220, 220, &x, &y) && x == 181 && y == 181);
  assert(browser_layout_local(round, 130, 210, &x, &y) && x == 91 && y == 171);
  assert(!browser_layout_local(round, 38, 100, &x, &y));
  assert(!browser_layout_local(round, 100, 38, &x, &y));
  assert(!browser_layout_local(round, 221, 100, &x, &y));
  assert(!browser_layout_local(round, 100, 221, &x, &y));
  assert(browser_layout_local(rect, 199, 227, &x, &y) && x == 199 && y == 227);
  puts("PASS round viewport clipping safety and screen-to-content touch coordinates");
}
