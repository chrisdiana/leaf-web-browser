![Leaf Web Browser — Browse the web on your wrist.](screenshots/banner.png)

# Leaf Web Browser

Leaf Web Browser is a small, read-only web browser for Pebble Time 2 (Emery). Enter addresses and manage bookmarks on the watch or in the Pebble phone app. Read pages and follow links on the watch.

## Features

- Read webpages and follow links with touch or buttons.
- Enter URLs and search sites with supported HTML search forms.
- Manage bookmarks on your watch or phone, with import/export backups.
- Choose light/dark themes, fonts, text sizes and taller touch targets.
- View optional inline JPEG, PNG and WebP previews; images default to Off.
- Load text in small chunks to keep watch memory use bounded.

```
Watch (C) <-- Bluetooth --> Pebble phone app (PebbleKit JS) <-- HTTP(S) --> website
```

No proxy server, API key, or additional phone app is needed. The phone downloads HTML or plain text, cleans it up, and sends one text page at a time to the watch. Nothing from downloaded pages executes.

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
- **Font:** Monospace, Sans, or Sans bold.
- **Size:** Small, Medium, or Large. Monospace uses 12/16/20px; Sans styles use 14/18/24px. Wrapping uses actual font metrics.
- **Manage bookmarks:** Add a bookmark, select one to edit its name/address, Save, or explicitly confirm deletion. Watch edits appear in phone settings and survive app restarts. Watch URL editing supports up to 384 characters; longer existing URLs remain intact and can be edited on the phone.
- **Touch:** On or Off. Buttons can always turn it back on.
- **Images:** Off by default. When enabled, JPEG/PNG/WebP previews appear inline as their positions enter the reading viewport. Slots reserve space before downloading so the text does not jump. Scrolling and menu navigation remain available during background loads; failed images stay as placeholders until retried or reopened. Page actions → Images on this page still provides the separate list/viewer. The watch retains one preview bitmap at a time (at most 112 × 112 pixels / 12.3 KiB), freeing it when it scrolls away, the page changes or images are disabled. If two image slots overlap the viewport, the retained image stays visible and the other slot can be tapped to load it. The phone keeps one resized preview in memory to reduce repeat downloads. Images are never saved on the watch. Up to 32 distinct image addresses and 32 inline positions per extraction view are retained per document. Image downloads are limited to 1 MiB, source dimensions to 1 megapixel and 2048 pixels per side. Non-interlaced 8-bit PNGs, indexed PNGs, and static lossy/lossless WebP (including transparency) are supported. WebP dimensions are checked before decoding, with a 32 MiB cumulative typed-array allocation budget on the phone. Interlaced/16-bit PNG, SVG and animated formats are unsupported. Image hosts may need separate network permission.
- **Search this site:** Uses the search form detected on the current webpage, including Wikipedia. Available in Settings and Page actions. Enter a query on the watch, review it, then choose Search this site. Supports simple HTML GET search forms with one text/search field and hidden parameters; POST, JavaScript-only and complex forms are unsupported. Open the site home page if the current page has no supported form. Results use normal links, Back and bookmarks.
- **Taller items:** Optional 48-pixel menu rows for easier tapping, instead of the default compact 30-pixel rows. Applies to Home, Settings, links, actions, and bookmark menus. The choice persists on the watch; reading text and the keyboard keep their existing layouts.

Touch is enabled by default on supported hardware. Tap menu rows to activate them, swipe vertically to browse/scroll, swipe right to go Back, and tap link text or its numbered marker to open the destination webpage. Tapping ordinary text opens Page actions, as does Select. Link hit testing follows the current font, wrapping, text chunk, and scroll position. Tap the header to go Back outside the keyboard; the keyboard uses header arrows for page switching. Review text is confirmed only by the bottom action or Select. Keyboard swipes change pages. Non-navigational contacts and gestures interrupted by screen changes are ignored.

Cancelling a bookmark field edit leaves the saved bookmark unchanged. Concurrent phone edits cause a conflict message; reopen the bookmark list before retrying so the wrong item cannot be changed.

## Phone bookmark settings and backups

The phone page manages bookmarks only. Name/address fields and the JSON textarea explicitly use 16-pixel text to avoid mobile focus zoom, while normal pinch zoom remains available.

Use **Export JSON** to export the current editable draft, including unsaved edits. **Copy JSON** works through the clipboard or selects the text for manual copying. **Save file** uses the phone's native folder picker when available; ordinary browsers download a file instead. File access is isolated in the optional phone plugin and uses only handles selected by the user.

To import, choose a JSON file or paste JSON into the backup textarea. **Add imported bookmarks** merges by URL, preserving existing names; **Replace list from JSON** replaces only the draft after confirmation. Review the result and choose Save bookmarks. Invalid imports leave edits and saved bookmarks unchanged. Refresh reloads saved bookmarks after confirming that unsaved edits can be discarded.

Backups use `{"app":"Leaf Web Browser","version":1,"bookmarks":[{"label":"Example","url":"https://example.com/"}]}`. A plain array of bookmark objects is also accepted. The native file importer rejects files larger than 64 MiB to avoid exhausting phone memory; there is no separate count cap. Prior-version bookmark storage migrates automatically when saved.

## Limits and behavior

- Emery only; no CSS layout, JavaScript execution, general form rendering, website login, or downloads.
- Only HTTP(S) links are followed. Credentials in URLs and other URL schemes are rejected. TLS verification is provided by the phone's normal HTTP client.
- No app-set bookmark count limit. Collections live in phone storage; the watch receives at most 24 bookmarks per request, and the phone editor renders 50 per page. Storage failures leave the previous saved collection intact.
- 200 links per extraction view; five cached documents; ten Back-history entries.
- 20-second website timeout; 1 MiB maximum downloaded body; 128 KiB total retained normalized text per document, shared between Reader and Full-page views. Limit exhaustion is explicitly marked.
- A 2,800-character text page is transferred in acknowledged 180-character chunks. Fixed watch buffers reject malformed, out-of-order, oversized, or stale responses. The build uses about 50 KiB of watch RAM before heap allocation.
- Unsupported glyphs are transliterated or omitted for the bundled ASCII fonts. Named entities cover common punctuation; this is a small tokenizer, not a complete HTML5 rendering engine.
- Fragment links currently load their target page from the beginning. Documents requiring JavaScript, authentication, bot challenges, or unavailable servers may not be readable. No Reddit-specific behavior is included.
- Existing readable content survives website errors. Cache misses during Back reload the page; if offline, the current page remains available. The document cache is memory-only and is cleared when the phone runtime restarts.
- The phone runtime may briefly buffer the HTTP response before normalization. Progress/header checks abort oversized responses; the post-download UTF-8 size check also enforces the cap.

## Build and verify

```sh
npm ci
pebble build
npm test
```

`npm test` runs parser, URL, browser history/cache, network, transport, phone-settings, and native C reader tests. The native tests use AddressSanitizer and UndefinedBehaviorSanitizer. Run `npm ci` before building or testing to install the phone-side JPEG/PNG decoder dependencies.

The optional acceptance test uses a **private** Emery emulator and a local HTTP fixture server. It exercises the actual watch, phone JS, settings bridge, link navigation, pagination, cached Back, font/theme changes, error recovery, redirects, and live HTML sites:

```sh
# Use the Python environment containing pebble-tool and websocket-client.
~/.local/share/uv/tools/pebble-tool/bin/python tests/emulator.py
```

The first run starts the private emulator via `tests/start_emulator.py`; ports and its PID are recorded in `build/emulator.json`. Tests leave this emulator running for inspection and close their log-capture process and fixture server. To stop the private emulator, send SIGTERM to the PID in that file, then remove that state file before starting a new private emulator. This does not wipe the SDK's shared emulator.

The bookmark acceptance test (`tests/emulator_bookmarks.py`) exercises holding links to save without navigating, Home ordering/icons/divider, paging beyond the old limit, global bookmark IDs, the edit manager, and backup roundtrips. `tests/phone_browser.js` checks the settings at mobile width with real computed input font sizes, file bridge callbacks, staged imports, export, and pagination.

The inline-link acceptance test (`tests/emulator_links.py`) verifies direct navigation from anchor text, numbered markers, wrapped and scrolled fragments, plain text actions, Back restoration, alternate fonts, and drag suppression.

The search acceptance test (`tests/emulator_search.py`) verifies site search entry from Settings and Page actions, touch typing with spaces, query review, and cancellation back to the existing page. Unit tests cover submission URL encoding, result links, history and request errors.

The taller-row acceptance test (`tests/emulator_tall.py`) verifies row heights, touch hit targets, safe blank-space taps, branding, and persistence.

The layout acceptance test (`tests/emulator_layout.py`) checks full-height reading and menus, document progress across chunks, font reflow, notices, and keyboard/review controls.

The additional input acceptance test drives actual touchscreen contacts through QEMU, types a URL, creates/edits/cancels/deletes a bookmark, checks all font combinations and touch on/off, and reinstalls the app to check persistence:

```sh
~/.local/share/uv/tools/pebble-tool/bin/python tests/emulator_input.py
```

Screenshots and emulator logs are in `screenshots/`. Live fetching succeeded for `https://example.com/` and `https://text.npr.org/` during development; website compatibility can change.

## Credits

Architecture follows the sibling Pebble apps, particularly Agent Remote's phone networking and chunk transport and Habits' bundled settings bridge. The streaming-tokenizer and visible-line rendering approach was inspired by [PaperWeb](https://github.com/Artem76228/PaperWeb); the parser here is a new JavaScript implementation rather than a port of its Arduino code. IBM Plex Mono is bundled under the SIL Open Font License in `resources/fonts/OFL.txt`.

Phone image previews use jpeg-js (BSD-3-Clause; decoder Apache-2.0), pako (MIT/Zlib), and @stacksjs/ts-webp (MIT). See `THIRD_PARTY_NOTICES.md`.

The image acceptance test (`tests/emulator_images.py`) verifies opt-in persistence, no image downloads while disabled, PNG/JPEG/WebP resize and colors, pixel streaming, unsupported formats, cancellation, text restoration and allocation cleanup.

The inline image acceptance test (`tests/emulator_inline_images.py`) checks mixed text/image layout, scrolling during a delayed download, lazy loading, links beneath images, preview cache reuse, the separate image list, disabling and allocation cleanup.

WebP reference fixtures were generated with Pillow/libwebp. `tests/test_webp.js` checks matching preview pixels for lossy, lossless and alpha images; truncated/malformed containers; dimension limits; animation rejection; and the decoder allocation budget. Regenerate the pinned, phone-only decoder with `node scripts/vendor-webp-decoder.js`. This build step uses esbuild; no Node, Canvas or WebAssembly API is needed at runtime. A local fix corrects upstream 0.1.7’s lossless color-transform coefficient ordering, covered by the independent reference tests.

## Local release preparation

Source repository: [chrisdiana/leaf-web-browser](https://github.com/chrisdiana/leaf-web-browser) (public). See `SECURITY_REVIEW.md` for the initial upload review and excluded local artifacts.

See `PUBLISHING.md` for the release review checklist and `store/release.json` for the prepared candidate. Release preparation never uploads or publishes the app. Existing Leaf Browser bookmarks, backups, UUID and watch preferences remain compatible with the renamed app. Images default to Off on fresh installs; a user’s saved On/Off preference is retained on upgrade.
