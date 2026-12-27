#include "../src/c/layout.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
  BrowserLayout rect = browser_layout(200, 228, false);
  BrowserLayout round = browser_layout(260, 260, true);
  assert(rect.x == 0 && rect.y == 0 && rect.width == 200 && rect.height == 228);
  assert(round.x == 0 && round.y == 0 && round.width == 260 && round.height == 260);
  int x, y;
  assert(browser_layout_local(round, 259, 259, &x, &y) && x == 259 && y == 259);
  assert(!browser_layout_local(round, -1, 130, &x, &y));
  assert(!browser_layout_local(round, 130, 260, &x, &y));
  assert(browser_round_contains(260, 130, 130));
  assert(!browser_round_contains(260, 0, 0));
  assert(!browser_round_contains(260, 259, 259));
  assert(!browser_round_contains(260, 260, 130));
  assert(browser_round_span(260, 110, 24, 6).width > browser_round_span(260, 25, 24, 6).width);
  for (int height = 1; height <= 48; height++) {
    for (int top = 0; top + height <= 260; top++) {
      BrowserSpan span = browser_round_span(260, top, height, 6);
      if (!span.width) continue;
      for (int yy = top; yy < top + height; yy++) {
        assert(browser_round_contains(260, span.x, yy));
        assert(browser_round_contains(260, span.x + span.width - 1, yy));
      }
    }
  }
  assert(!browser_round_span(260, -1, 24, 6).width);
  assert(!browser_round_span(260, 240, 24, 6).width);
  assert(!browser_round_span(260, 100, 0, 6).width);
  puts("PASS full round viewport, circular chords and hit bounds");
}
