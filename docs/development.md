# Development

[Back to README](../README.md)

Run commands from the repository root. Install the Pebble SDK before building.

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

The shared-link acceptance test (`tests/emulator_open_link.py`) sends links the way another phone app does: at launch, while reading, with an error, too long, with an unsupported scheme, and while typing.

The search acceptance test (`tests/emulator_search.py`) verifies site search entry from Settings and Page actions, touch typing with spaces, query review, and cancellation back to the existing page. Unit tests cover submission URL encoding, result links, history and request errors.

The taller-row acceptance test (`tests/emulator_tall.py`) verifies row heights, touch hit targets, safe blank-space taps, branding, and persistence.

The layout acceptance test (`tests/emulator_layout.py`) checks full-height reading and menus, document progress across chunks, font reflow, notices, and keyboard/review controls.

The additional input acceptance test drives actual touchscreen contacts through QEMU, types a URL, creates/edits/cancels/deletes a bookmark, checks all font combinations and touch on/off, and reinstalls the app to check persistence:

```sh
~/.local/share/uv/tools/pebble-tool/bin/python tests/emulator_input.py
```

Screenshots and emulator logs are in `screenshots/`. Live fetching succeeded for `https://example.com/` and `https://text.npr.org/` during development; website compatibility can change.

The image acceptance test (`tests/emulator_images.py`) verifies opt-in persistence, no image downloads while disabled, PNG/JPEG/WebP resize and colors, pixel streaming, unsupported formats, cancellation, text restoration and allocation cleanup.

The inline image acceptance test (`tests/emulator_inline_images.py`) checks mixed text/image layout, scrolling during a delayed download, lazy loading, links beneath images, preview cache reuse, the separate image list, disabling and allocation cleanup.

WebP reference fixtures were generated with Pillow/libwebp. `tests/test_webp.js` checks matching preview pixels for lossy, lossless and alpha images; truncated/malformed containers; dimension limits; animation rejection; and the decoder allocation budget. Regenerate the pinned, phone-only decoder with `node scripts/vendor-webp-decoder.js`. This build step uses esbuild; no Node, Canvas or WebAssembly API is needed at runtime. A local fix corrects upstream 0.1.7’s lossless color-transform coefficient ordering, covered by the independent reference tests.

## Local release preparation

Source repository: [chrisdiana/leaf-web-browser](https://github.com/chrisdiana/leaf-web-browser) (public). See [security review](../SECURITY_REVIEW.md) for the initial upload review and excluded local artifacts.

See [publishing guide](../PUBLISHING.md) for the release review checklist and `store/release.json` for the prepared candidate. Release preparation never uploads or publishes the app. Existing Leaf Browser bookmarks, backups, UUID and watch preferences remain compatible with the renamed app. Images default to Off on fresh installs; a user’s saved On/Off preference is retained on upgrade.

## Round 2 acceptance

The 1.11.0 candidate manifest includes Emery and Gabbro. The local preview builder copies only build inputs to an isolated project under `build/`, builds both targets there, and writes a separate preview PBW. It does not change the store manifest or publish anything.

```sh
~/.local/share/uv/tools/pebble-tool/bin/python tools/build_round_preview.py
~/.local/share/uv/tools/pebble-tool/bin/python tests/start_emulator.py --platform gabbro --fresh
LEAF_TEST_PBW="$PWD/releases/leaf-web-browser-1.11.0-round-preview.pbw" ~/.local/share/uv/tools/pebble-tool/bin/python tests/emulator_round.py
```

Use fresh test flash for the default-setting checks; stop that specific private emulator before repeating `--fresh`. `--store` selects a separate release-test emulator. Emulator ports, flash and logs stay local.

Native tests cover circular chord bounds, variable-width text flow, proportional link offsets, image phases and terminal scrolling. The emulator acceptance checks menus, scrolled links, the final text, URL/search typing, dark mode, taller rows, images and allocation cleanup. `LEAF_TEST_PBW` also lets the Time 2 checks install the preview without replacing the published artifact.
