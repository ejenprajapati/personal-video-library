# Personal Video Library v1.0.0

A local-first Chrome extension (Manifest V3) for saving, organizing, searching, and backing up videos, movies, TV series, anime, playlists, and bookmarks from across the web — stored privately in your browser with no accounts, no backend, and no tracking.

## Main Features

- **Multiple ways to save:** Toolbar popup, keyboard shortcut (`Alt + Shift + S`), right-click context menus (save page or link target), and manual URL entry in the dashboard.
- **Metadata & thumbnail extraction:** Reads JSON-LD structured data, Open Graph, and standard meta tags, with a dedicated YouTube provider (watch, Shorts, live, and `youtu.be` canonicalization plus `hqdefault.jpg` thumbnail fallback) and conservative public-page adapters for GoPlay and KissKH.
- **Primary libraries & saved views:**
  - Every saved item belongs to one primary library (`Videos`, `Movies`, `TV Series`, `Anime`, `Playlists`, `Bookmarks`, and `Uncategorized`).
  - Create custom libraries with a base classification and description; rename, reorder, hide, and restore libraries. Deleting a custom library requires selecting an explicit destination for its existing items — items are never deleted.
  - Create, edit, rename, and delete custom saved views storing filter combinations (library, source, collection, tag, watch status, archived status, date range, search query, and sort order). System views (`Recently Saved`, `Want to Watch`, `Watching`, `Completed`, `Archived`) can be hidden and restored.
- **Organization:** Automatic hostname-based sources (YouTube, Netflix, Vimeo, Twitch, and generic hosts), many-to-many collections, normalized tags with deterministic local smart-tag suggestions, and series/episode tracking with computed progress and detach protection.
- **Dashboard, search & layout:** Debounced global MiniSearch across titles, libraries, tags, collections, series, creators, descriptions, sources, and URLs; composable filters and sorting; clean navigation reset between sections; Edit and Organize dialogs; bulk selection/deletion; card size (`Small`, `Medium`, `Large`) and max columns (`2–6`) preferences; and Light / Dark / System themes.
- **Duplicate protection:** Consistent detection across all save entry points using normalized URLs (preserving YouTube canonicalization). Duplicates display `"Already in your library."` with an option to open the existing item without creating a second record or overwriting user data.
- **Backup, export & restore:** Versioned JSON backup (v2, with backwards-compatible v1 import), strict pre-import validation, atomic Merge (default) and typed-confirmation Replace (`REPLACE`), and RFC-4180 CSV export (UTF-8 BOM, CRLF endings).

## Privacy & Local-First Behavior

- All data is stored locally in your browser's IndexedDB database (`personal-video-library`).
- No accounts, no backend server, no analytics, and no telemetry.
- Minimal Manifest V3 permissions: `activeTab`, `scripting`, and `contextMenus` only. No broad host permissions and no always-on content scripts.
- Startup downgrade safety displays a clear update notice if an older extension version encounters a newer database schema.

## Installation (Unpacked Chrome Extension)

This is an unpacked/developer-mode release, **not** a Chrome Web Store installation. You do not need Node.js, npm, or Git.

1. Download **`Personal-Video-Library-v1.0.0.zip`** from the Assets section below.
2. **Extract the ZIP** into a permanent folder (do not delete or move this folder after installing).
3. Open Google Chrome and navigate to `chrome://extensions`.
4. Turn on **Developer mode** (top-right toggle).
5. Click **Load unpacked**.
6. Select the extracted folder containing **`manifest.json`**.
7. Confirm **Personal Video Library** appears in your extensions list (version `1.0.0`).

To update later, download and extract the newer release ZIP, then replace the unpacked folder contents or load the new folder and click **Reload** on `chrome://extensions`.

## Compatibility Requirements

- Chromium-based browser with Manifest V3 support (Google Chrome, Microsoft Edge, Brave, etc.).
- Desktop browser recommended for full dashboard layout preferences and keyboard shortcuts.

## Known Limitations

- Context-menu saves with low classification confidence open a dashboard tab for confirmation (Chrome MV3 cannot programmatically open the toolbar popup from a background worker).
- Real Google Chrome GUI installation, `Alt + Shift + S`, GoPlay/KissKH live pages, and spreadsheet verification of CSV exports should be smoke-tested manually on your target browser.
- Hotlinked thumbnails may fall back to placeholders if removed or blocked by their publisher.
- Legacy Dexie v2 → v3 upgrades map missing/`other`/unknown `contentType` values to `library-bookmark` rather than `library-uncategorized` (documented from Phase 3.4.3).
