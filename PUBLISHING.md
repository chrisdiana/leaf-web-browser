# Leaf Web Browser release

Publication was explicitly authorized on December 24, 2026 under author Chris Diana. Published version 1.9.1: https://apps.repebble.com/a4180fb57d6f4613ae152284 . The release download, five screenshots and both icons were verified against the local candidate. The 720 × 320 banner was exported with explicit local-resize approval and added to the live listing. See `store/published.json` for verification details. The source snapshot and store kit remain private local files.

The published version is 1.9.1 for Pebble Time 2 (Emery), category Tools & Utilities. The original UUID is retained. The watch header intentionally uses the shorter title Leaf Browser. Fresh installs use Sans Medium and taller menu items, with images Off; existing saved preferences are respected.

## Prepared files

- `releases/leaf-web-browser-1.9.1.pbw`: installable candidate with third-party and font license notices; original binary/resource entries are unchanged.
- `releases/leaf-web-browser-1.9.1-source.zip`: private local source snapshot for review; not embedded in the public binary.
- `artifacts/LeafWebBrowser-1.9.1-store-kit.zip`: candidate, artwork, listing copy and validation report.
- `store/description.txt` and `store/release-notes.txt`: proposed listing copy.
- `screenshots/banner.png`: store banner, 720 × 320.
- `screenshots/banner-social-square.png`: square social artwork.
- `resources/store/icon_80x80.png` and `icon_144x144.png`: native-leaf store icons.
- `screenshots/emery_home.png`, `emery_reading.png`, `emery_links.png`, `emery_search.png`, `emery_settings.png`: five unframed native store screenshots. `emery_dark.png` is an additional review screenshot.
- `store/release.json`: identity, hashes, dimensions, test evidence and remaining device checks.

Marketing watch renders are separate from native screenshots. The watch UI inserts use actual captured screens showing original demo content served by the capture script. Demo bookmarks/content are emulator-only and are not bundled as user data. The source archive excludes emulator flash, caches, logs, node_modules, credentials and private browsing data.

## Rebuild and local validation

```sh
npm ci
npm test
pebble build
~/.local/share/uv/tools/pebble-tool/bin/python tools/create_store_icons.py
~/.local/share/uv/tools/pebble-tool/bin/python tools/capture_store.py
~/.local/share/uv/tools/pebble-tool/bin/python tools/prepare_store.py
```

The capture uses `build/store-emulator.json` and its own fresh flash, separate from the development emulator and physical watch. Review every screenshot and both marketing images before publication. Generated marketing prompts and provenance are in `store/`.

## Review before any publication

- Confirm name, copy, banner, social image, icon and the five selected screenshots.
- Confirm the paired-phone requirement, supported image formats, limits and default image setting are accurately described.
- Check iPhone background page/image loading, new-domain permission prompts and native bookmark import/export on the physical phone. Automated tests do not establish all physical-phone behavior.
- TechCrunch compatibility has not been established end to end: direct requests from the development environment returned HTTP 403. WebP decoding has independent reference and emulator coverage.
- Source repository: https://github.com/chrisdiana/leaf-web-browser . Public visibility and adding this source URL to the app store listing were authorized on December 26, 2026. First-party licensing remains unchanged.

When publication is explicitly requested later, recheck the release artifact hashes and current store requirements first. The current Pebble appstore requirements are a 4.4 MB PBW maximum, up to five 200 × 228 Emery screenshots, a 720 × 320 banner, and optional 80/144-pixel icons.

Reference: https://developer.repebble.com/guides/appstore-publishing/preparing-a-submission/

## Round 2 candidate (not published)

Version 1.10.0 adds Gabbro (Pebble Round 2) alongside Emery. Build, unit tests and emulator acceptance cover both platforms. Round store screenshots must be 260 × 260; Time 2 screenshots remain 200 × 228. Run release preparation after the new captures are reviewed. Publishing a new binary release is a separate step; do not drop either platform from the bundle.
