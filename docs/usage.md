# Using Leaf Web Browser

[Back to README](../README.md)

## Install and use

1. Install `build/pebble-text-browser.pbw` through the Pebble mobile app.
2. Allow Internet access for the sites you choose. Local Network is optional for local webpages; ReadFiles/WriteFiles are optional for bookmark backup files.
3. Open Leaf Web Browser on the watch. Home shows **Last visited** first, followed by bookmarks. A divider separates **Enter URL** and **Settings** at the bottom; these three special rows have icons.
4. Enter URLs on the watch, or open the app's phone settings to add/edit/reorder bookmarks. Choose **Save bookmarks** to commit phone edits.
5. Hold link text or its numbered marker while browsing to open **Open link / Save bookmark**. In the Links list, hold a row or hold Select for the same menu. Page actions can also bookmark the current page.
6. Large bookmark collections have **More bookmarks / Previous bookmarks** on Home and in the edit manager. The phone page displays 50 editable bookmarks at a time.

Requires a current Pebble mobile app supporting bundled settings pages (`configPage`), `configmessage`, and network permissions. Bluetooth and phone connectivity are required for loading content. End-to-end behavior is verified in the SDK phone simulator and Emery emulator; the app is also installed through the connected Pebble phone app.

The listing and launcher name is **Leaf Web Browser**; the compact watch header says **Leaf Browser**, with a small leaf beside the Home title and a calm teal title bar. The project folder, PBW filename, app UUID, bookmarks, and stored preferences retain their existing identities for seamless updates.

## Watch controls

- **Up / Down:** scroll text or move through menus. Hold to repeat.
- **Select:** open a bookmark, follow a selected link, or open Page actions while reading.
- **Back:** return from menus to the page, return to the previous document, or cancel an in-progress request. Back from Home exits.
- **Hold Back:** system exit.

Page actions include links on the current text page, next/previous text page, save bookmark, refresh, Reader/Full page, font size, theme, Home, and Settings. Link markers such as `[3]` identify links in the text. Large link menus offer **More links**.

The reader uses the full area below the title bar. Reading progress appears at the top right and spans the whole retained document, across text chunks; `*` marks shortened content and Page actions explains the limit. Routine bottom hints are removed from reading and menus. Errors appear in a dismissible Notice screen. Keyboard buttons and text-review confirmation remain available.

Long documents are divided into text pages. Scroll within a text page, then choose **Next text page** from actions. Going to the previous text page places you near its end. Back restores the previous document's text page and scroll position. History is kept for the current phone runtime; the last visited URL, extraction mode, and latest reported reading position persist. Scrolling alone updates watch state; that position is reported with the next navigation/action request.

Reader prefers the first `<main>` or `<article>` region when available. Choose **Full page / Reader** to see navigation or other text outside it. Plain-text pages preserve line breaks and indentation. Font style, font size, theme, and touch preferences persist on the watch.

## On-watch typing and Settings

**Enter URL** opens a paged touch keyboard. Swipe left/right (or up/down), or tap the header arrows, to switch between two letter pages, numbers, and symbols. Tap a key to insert it. `Aa` toggles uppercase on the second letter page. The bottom bar offers **Delete**, **Space** (bookmark names), and **Done**. Tap the left/right half of the text preview to move the insertion cursor. Done shows the full text for review; scroll if necessary, then Select or tap the bottom confirmation to open/use it. Back returns to typing; Back from typing cancels the field edit.

Buttons also work: Up/Down move the keyboard highlight, Select inserts the highlighted key or activates Delete/Space/Done. Up from the first key highlights the header; Select switches keyboard pages. Hold Select to review.

The last Home item, **Settings**, contains:

- **Theme:** Light or Dark.
- **Font:** Monospace, Sans, or Sans bold. Fresh installs default to Sans; existing choices are preserved.
- **Size:** Small, Medium, or Large. Fresh installs default to Medium. Monospace uses 12/16/20px; Sans styles use 14/18/24px. Wrapping uses actual font metrics.
- **Manage bookmarks:** Add a bookmark, select one to edit its name/address, Save, or explicitly confirm deletion. Watch edits appear in phone settings and survive app restarts. Watch URL editing supports up to 384 characters; longer existing URLs remain intact and can be edited on the phone.
- **Touch:** On or Off. Buttons can always turn it back on.
- **Images:** Off by default. When enabled, JPEG/PNG/WebP previews appear inline as their positions enter the reading viewport. Slots reserve space before downloading so the text does not jump. Scrolling and menu navigation remain available during background loads; failed images stay as placeholders until retried or reopened. Page actions → Images on this page still provides the separate list/viewer. The watch retains one preview bitmap at a time (at most 112 × 112 pixels / 12.3 KiB), freeing it when it scrolls away, the page changes or images are disabled. If two image slots overlap the viewport, the retained image stays visible and the other slot can be tapped to load it. The phone keeps one resized preview in memory to reduce repeat downloads. Images are never saved on the watch. Up to 32 distinct image addresses and 32 inline positions per extraction view are retained per document. Image downloads are limited to 1 MiB, source dimensions to 1 megapixel and 2048 pixels per side. Non-interlaced 8-bit PNGs, indexed PNGs, and static lossy/lossless WebP (including transparency) are supported. WebP dimensions are checked before decoding, with a 32 MiB cumulative typed-array allocation budget on the phone. Interlaced/16-bit PNG, SVG and animated formats are unsupported. Image hosts may need separate network permission.
- **Search this site:** Uses the search form detected on the current webpage, including Wikipedia. Available in Settings and Page actions. Enter a query on the watch, review it, then choose Search this site. Supports simple HTML GET search forms with one text/search field and hidden parameters; POST, JavaScript-only and complex forms are unsupported. Open the site home page if the current page has no supported form. Results use normal links, Back and bookmarks.
- **Taller items:** Enabled by default on fresh installs, using 48-pixel menu rows for easier tapping. Turn it off for compact 30-pixel rows. Existing saved choices are preserved. Applies to Home, Settings, links, actions, and bookmark menus; reading text and the keyboard keep their existing layouts.

Touch is enabled by default on supported hardware. Tap menu rows to activate them, swipe vertically to browse/scroll, swipe right to go Back, and tap link text or its numbered marker to open the destination webpage. Tapping ordinary text opens Page actions, as does Select. Link hit testing follows the current font, wrapping, text chunk, and scroll position. Tap the header to go Back outside the keyboard; the keyboard uses header arrows for page switching. Review text is confirmed only by the bottom action or Select. Keyboard swipes change pages. Non-navigational contacts and gestures interrupted by screen changes are ignored.

Cancelling a bookmark field edit leaves the saved bookmark unchanged. Concurrent phone edits cause a conflict message; reopen the bookmark list before retrying so the wrong item cannot be changed.

For phone bookmark editing and backups, see [Bookmarks and backups](bookmarks.md). For supported formats and memory limits, see [Technical details](technical-details.md).

## Pebble Round 2

Round 2 support is available in the 1.11.0 store release alongside Time 2. All controls remain available through buttons and touch. The preview fills the circular display, wrapping text and positioning controls around its curved edges.

![Round 2 reader](../screenshots/gabbro_reading.png)

## Reading and recovery improvements (1.12.0 candidate)

Scroll again at the end of a text chunk to get a Continue reading prompt; Select loads the next chunk and Back keeps your place. Reading position is saved after a short pause, with local recovery data for app restarts. Phone storage failures do not stop reading. Website failures offer Select to Retry and Back to dismiss; HTTP 429 cooldowns honor the website’s Retry-After response.

Search bookmarks from Home or Manage bookmarks using the on-watch keyboard. Results match names and addresses and retain the original bookmark IDs. Phone settings has a matching search field; filtering never excludes bookmarks from saves or backups. Editing is locked during async operations to keep newer edits from being overwritten by a save response.
