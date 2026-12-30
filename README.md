# Personal Video Library

A local-first Chrome extension (Manifest V3) for saving, organizing, searching,
and backing up videos, movies, TV series, anime, playlists, and bookmarks from
across the web — stored privately inside your browser with zero accounts, zero
backend, and zero tracking.

## Features

- **Multiple save entry points**
  - Toolbar popup with inline save-time tagging and primary-library selection.
  - Keyboard shortcut (`Alt + Shift + S`) opening a post-save tagging/library confirmation banner.
  - Right-click context menus (save page or link target).
  - Manual URL entry in the dashboard sidebar.
- **Automatic metadata & thumbnail extraction**
  - On-action content extractor reading JSON-LD structured data, Open Graph, standard meta tags, and page titles.
  - Dedicated YouTube provider (watch, Shorts, live, `youtu.be` canonicalization, title cleanup, channel, and `hqdefault.jpg` thumbnail fallback).
  - Conservative public-page adapters for GoPlay and KissKH; graceful fallback when sites expose minimal metadata.
- **Primary libraries & saved views**
  - Every saved item belongs to exactly one primary library (`Videos`, `Movies`, `TV Series`, `Anime`, `Playlists`, `Bookmarks`, `Uncategorized`).
  - Create custom libraries with a base classification and optional description; rename, reorder, hide/restore libraries; delete custom libraries only with an explicit item-move destination (items are never deleted).
  - Saved views store filter combinations (library, source, collection, tag, watch status, archived flag, date range, search query, and sort order). System views (`Recently Saved`, `Want to Watch`, `Watching`, `Completed`, `Archived`) can be hidden/restored; custom views can be created, edited, renamed, and deleted.
- **Organization**
  - Automatic hostname-based **Sources** (YouTube, Netflix, Vimeo, Twitch, plus generic hosts).
  - Many-to-many **Collections** (deleting a collection never deletes items).
  - Normalized **Tags** with deterministic local smart-tag suggestions (`suggested` vs `manual` origin tracking; toggleable).
  - **Series & episodes** with season/episode numbers, ordered views, computed progress, and series-detach confirmation protection.
- **Full dashboard, search & filtering**
  - Debounced global **MiniSearch** across title, library name, tags, collections, series, creator, description, source, and URL.
  - Composable toolbar filters (library, source, collection, watch status, tag, date range) and sorting (`Recently added`, `Oldest added`, `Alphabetical`, `Recently updated`).
  - Clean navigation reset: switching between **All Saved**, **Libraries**, **Library Views**, **Sources**, **Collections**, and **Series** clears stale filters so each destination shows its full set of items.
  - Full **Edit** and **Organize** dialogs, inline watch-status dropdowns, section-scoped **Bulk selection & deletion**, responsive grid/list modes, and persisted **Card size** (Small/Medium/Large) + **Max cards per row** (2–6) preferences.
  - Light / Dark / System themes applied before first paint across popup and dashboard.
- **Duplicate protection**
  - Consistent detection across all four entry points using provider-aware normalized URLs.
  - Duplicates display `"Already in your library."` with an action to open the existing item — no second record, no suggestion prompt, no metadata overwrite.
  - Explicit **Refresh info** action updates extracted fields while preserving explicit user library/classification choices, tags, notes, collections, series, and watch status.
- **Backup, export & restoration**
  - Versioned **JSON backup (v2)** exporting items, libraries, saved views, collections, tags, series, join tables, and preferences with ISO-8601 timestamps and deterministic ordering.
  - Backwards-compatible import for legacy **v1** JSON backups.
  - Strict pre-import validation (schema, version, URL safety, enums, duplicate IDs/names, dangling references, orphan episode fields) with zero DB writes on error.
  - **Merge** mode (default; skips duplicate URLs, reuses matching entities, remaps IDs, preserves preferences) and **Replace** mode (requires typing `REPLACE`, atomic single-transaction rollback on failure).
  - **CSV export** (RFC-4180 escaping, UTF-8 BOM, CRLF endings, `; ` multi-values, `library_name`, `series_title`, ISO-8601 dates).

## Supported websites

| Support level | Sites | Behavior |
|---|---|---|
| Dedicated provider | YouTube | Canonical URL deduplication (watch/Shorts/live/`youtu.be`), metadata & thumbnail fallback (`hqdefault.jpg`) |
| Recognized sources | Netflix, Vimeo, Twitch | Source registry grouping/display name; generic public metadata extraction |
| Public-page adapters | GoPlay, KissKH | Conservative public metadata hints; no private APIs or auth scraping |
| Any other site | Any `http`/`https` URL | Manual/link saves store URL + derived source/title; page saves extract available OG/JSON-LD/title metadata |

## Installation

Prerequisites: [Node.js](https://nodejs.org/) 20+ (developed on Node 22) and a Chromium browser supporting Manifest V3 (Chrome or Edge).

```bash
git clone https://github.com/ejenprajapati/personal-video-library.git
cd personal-video-library
npm install
npm run build
```

Load unpacked:

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the generated `dist/` folder.

## Backup and restoration

1. Open the dashboard and click **Backup & Restore** in the sidebar.
2. **Export JSON** saves a complete v2 backup (`personal-video-library-backup-YYYY-MM-DD.json`) and records the last export timestamp.
3. **Export CSV** saves a spreadsheet-friendly inventory (`personal-video-library-YYYY-MM-DD.csv`).
4. **Import JSON** validates the file first and shows a live preview (counts, duplicates, warnings, or errors). Choose **Merge** (default) to keep existing items and add new ones, or **Replace** (type `REPLACE` to confirm) to atomically replace the database.

## Development & testing

```bash
npm install        # install dependencies
npm run dev        # Vite + CRXJS dev server
npm run typecheck  # strict TypeScript check (tsc --noEmit)
npm run lint       # ESLint check
npm test           # Vitest unit, integration, and component tests
npm run build      # production build into dist/ (app + content extractor)
```

## Security & privacy

- **Local-first:** all data lives in IndexedDB (`personal-video-library`). No backend, accounts, analytics, or telemetry.
- **Minimal MV3 permissions:** `activeTab`, `scripting`, and `contextMenus` only. No `host_permissions` and no always-on content scripts.
- **Zero remote code / zero background fetches:** the extension never calls `fetch()` or `eval()`, never uses `dangerouslySetInnerHTML`, and validates `http`/`https` URLs across saves, links, and imports.
- **Downgrade safety:** if an older extension version encounters a newer IndexedDB schema (`VersionError`), both dashboard and popup render a safe update notice instead of crashing.

## Known limitations

- Context-menu uncertain saves open a dashboard tab for confirmation (MV3 cannot programmatically open the toolbar popup).
- Real Google Chrome `--load-extension` restrictions mean final unpacked-load smoke checks should be run manually via `chrome://extensions` (especially `Alt + Shift + S` and real streaming sites like GoPlay/KissKH).
- Hotlinked thumbnail images may fail to load if removed by their publisher; graceful placeholders are shown.
- In Dexie v3 migration (`src/db/database.ts`), missing/legacy `other`/unknown `contentType` values currently backfill to `library-bookmark` rather than `library-uncategorized` (documented from Phase 3.4.3).
- Pre-existing non-failing React `act(...)` warnings appear in several jsdom component tests, and Vite emits a future-default notice for extensionless `./manifest.config` import in `vite.config.ts`.

## Documentation

- [SPEC.md](SPEC.md) — product requirements and behavior contract
- [ARCHITECTURE.md](ARCHITECTURE.md) — system architecture, MV3 lifecycle, and search design
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) — Dexie v3 schema, relationships, and backup v2 contract
- [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) — phase roadmap and completion status
- [HANDOFF.md](HANDOFF.md) — latest implementation, verification, and Git handoff notes
