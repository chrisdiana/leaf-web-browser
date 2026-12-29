# Technical details

[Back to README](../README.md)

## How it works

```
Watch (C) <-- Bluetooth --> Pebble phone app (PebbleKit JS) <-- HTTP(S) --> website
```

No proxy server, API key, or additional phone app is needed. The phone downloads HTML or plain text, cleans it up, and sends one text page at a time to the watch. Nothing from downloaded pages executes.

## Limits and behavior

- Released target: Pebble Time 2 (Emery, 200 × 228). the 1.11.0 candidate adds Pebble Round 2 (Gabbro, 260 × 260); no CSS layout, JavaScript execution, general form rendering, website login, or downloads.
- Only HTTP(S) links are followed. Credentials in URLs and other URL schemes are rejected. TLS verification is provided by the phone's normal HTTP client.
- No app-set bookmark count limit. Collections live in phone storage; the watch receives at most 24 bookmarks per request, and the phone editor renders 50 per page. Storage failures leave the previous saved collection intact.
- 200 links per extraction view; five cached documents; ten Back-history entries.
- 20-second website timeout; 1 MiB maximum downloaded body; 128 KiB total retained normalized text per document, shared between Reader and Full-page views. Limit exhaustion is explicitly marked.
- A 2,800-character text page is transferred in acknowledged 180-character chunks. Fixed watch buffers reject malformed, out-of-order, oversized, or stale responses. The build uses about 50 KiB of watch RAM before heap allocation.
- Unsupported glyphs are transliterated or omitted for the bundled ASCII fonts. Named entities cover common punctuation; this is a small tokenizer, not a complete HTML5 rendering engine.
- Fragment links currently load their target page from the beginning. Documents requiring JavaScript, authentication, bot challenges, or unavailable servers may not be readable. No Reddit-specific behavior is included.
- Existing readable content survives website errors. Cache misses during Back reload the page; if offline, the current page remains available. The document cache is memory-only and is cleared when the phone runtime restarts.
- The phone runtime may briefly buffer the HTTP response before normalization. Progress/header checks abort oversized responses; the post-download UTF-8 size check also enforces the cap.

## Links from other phone apps

An Android app listed in `companionApp` (`package.json`) can open a page in Leaf. Using PebbleKit 2, it starts Leaf on the watch, then sends an AppMessage with two strings:

| Key | Value |
| --- | --- |
| `Op` (1) | `openUrl` |
| `Url` (12) | The address, up to 384 characters |

Leaf holds the link until its phone code is ready and Home has loaded, then opens it like a typed address, with the same address checks. A link that arrives while the user is typing or editing a bookmark is ignored. An error or Back drops a held link.

The Pebble app asks the user before it lets a listed app exchange messages with Leaf, and an allowed app also receives the messages Leaf sends to its own phone code. `required` is `false`, so Leaf works the same without any of these apps.

## Round display layout

The unreleased Round 2 preview uses the full 260 × 260 circular display. Each text line wraps to the available chord at its height; menus and keyboard rows use the same circular geometry. The title and progress sit in a curved header cap, with a scrollbar following the edge. Link taps use the exact source offsets of the rendered lines, including after scrolling. Image slots retain their scroll phase. Time 2 retains its rectangular layout.
