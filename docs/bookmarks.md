# Bookmarks and backups

[Back to README](../README.md) · [Watch controls and settings](usage.md)

The phone page manages bookmarks only. Name/address fields and the JSON textarea explicitly use 16-pixel text to avoid mobile focus zoom, while normal pinch zoom remains available.

Use **Export JSON** to export the current editable draft, including unsaved edits. **Copy JSON** works through the clipboard or selects the text for manual copying. **Save file** uses the phone's native folder picker when available; ordinary browsers download a file instead. File access is isolated in the optional phone plugin and uses only handles selected by the user.

To import, choose a JSON file or paste JSON into the backup textarea. **Add imported bookmarks** merges by URL, preserving existing names; **Replace list from JSON** replaces only the draft after confirmation. Review the result and choose Save bookmarks. Invalid imports leave edits and saved bookmarks unchanged. Refresh reloads saved bookmarks after confirming that unsaved edits can be discarded.

Backups use `{"app":"Leaf Web Browser","version":1,"bookmarks":[{"label":"Example","url":"https://example.com/"}]}`. A plain array of bookmark objects is also accepted. The native file importer rejects files larger than 64 MiB to avoid exhausting phone memory; there is no separate count cap. Prior-version bookmark storage migrates automatically when saved.
