# Personal Video Library

A local-first Chrome extension for saving, organizing, and revisiting videos,
movies, TV series, anime, and playlists from across the web — in one private,
searchable library stored entirely in your browser.

## Overview

Browser bookmarks and history make it hard to keep a personal video
collection: links scatter across YouTube watch-later lists, streaming-site
favorites, tabs you meant to close, and chat messages. **Personal Video
Library** gives those links a proper home. Save a video from any website, and
the extension captures its title, thumbnail, source, and other available
metadata, then helps you organize it by source, collections, and tags —
including locally generated tag suggestions you confirm at save time.

Everything is stored **locally in IndexedDB**. There is no account, no
backend, and no tracking: your library never leaves your browser unless you
export it (backup/export is planned — see [Roadmap](#roadmap)).

## Features

Implemented today:

- **Three ways to save** — toolbar popup, keyboard shortcut
  (`Alt + Shift + S`), context menus (page or link), plus manual URL entry in
  the dashboard.
- **Automatic metadata extraction** — structured data (JSON-LD), Open Graph,
  and standard page metadata, with a dedicated YouTube provider (title
  cleanup, channel, content-type hints, thumbnail derivation). Saving never
  fails just because a site exposes little metadata.
- **Real thumbnails** on dashboard cards, with graceful placeholders when an
  image is unavailable or fails to load.
- **Source organization** — items are grouped automatically by website
  (YouTube, Netflix, Vimeo, Twitch, or the hostname for any other site).
- **Collections** — your own groupings, independent of sources; an item can
  belong to several collections.
- **Tags with local smart suggestions** — deterministic, on-device
  suggestions computed from title/description/creator. At save time (popup,
  shortcut tagging page, or dashboard manual save) you pick which to keep;
  accepted suggestions are tagged as `suggested`, hand-typed tags as
  `manual`. No AI service is involved.
- **Series & episodes** — group episodes under a series with season/episode
  numbers, ordered views, and computed progress counts.
- **Duplicate protection** — conservative URL normalization plus
  YouTube-aware canonicalization (watch/Shorts/live/`youtu.be` are the same
  video; different IDs are never merged), with an explicit “Refresh info”
  action that preserves your notes, tags, and status.
- **Bulk selection & deletion** — section-scoped select mode (e.g. every
  YouTube item, or every item in a collection) with confirmation, executed
  transactionally so no orphaned tag/collection links remain.
- **Responsive dashboard** — collapsible desktop sidebar (persisted) and a
  slide-in navigation drawer on tablet/mobile widths.
- **Light / Dark / System themes** — shared by popup and dashboard,
  persisted, applied before first paint, and following OS changes live in
  System mode.

Planned (not yet implemented): full-text search & filtering, watch-status
management UI and notes editing, metadata editing form, and JSON/CSV
backup & restore. See [Project status](#project-status).

## Screenshots

Screenshots are not committed yet. When captured, they will live in
`docs/screenshots/` (e.g. `docs/screenshots/dashboard-light.png`,
`docs/screenshots/dashboard-dark.png`, `docs/screenshots/popup-save.png`,
`docs/screenshots/mobile-drawer.png`) and be linked from this section.
Feel free to add real captures there — please don't commit placeholder
images in their place.

## Supported websites

The extension is source-independent: **any http/https URL can be saved**
manually or from a page/link context menu. Metadata quality depends on what
the page exposes:

| Support level | Sites | Notes |
|---|---|---|
| Dedicated provider | YouTube | Metadata extraction, thumbnail derivation (`hqdefault` fallback) for watch/Shorts/live/`youtu.be`, duplicate canonicalization across formats |
| Recognized sources | Netflix, Vimeo, Twitch | Display name/ grouping via the source registry; generic metadata extraction |
| Generic extraction | KissKH, GoPlay, and other video sites | Open Graph / JSON-LD / meta / title extraction when saving from the loaded page |
| URL-only fallback | Any other http/https link | Manual and link saves store the URL with source/title derived from the URL; you can organize it immediately and enrich it later |

The extension only reads public page metadata. It does not download,
stream, or intercept video files, and it does not bypass sign-ins, DRM, or
other access restrictions.

## Technology stack

- **React 19 + TypeScript** (strict) and **Vite 8**
- **Tailwind CSS v4** with **shadcn/ui-style** components (Radix primitives,
  class-variance-authority, Lucide icons)
- **Chrome Extension Manifest V3** — background service worker, on-action
  content extraction, CRXJS build tooling
- **Dexie.js / IndexedDB** for all local persistence, with
  `dexie-react-hooks` live queries
- **Vitest + Testing Library + jsdom + fake-indexeddb** for unit,
  integration, and component tests; ESLint for linting

## Architecture overview

```mermaid
flowchart LR
  User["User"] --> Popup["Toolbar popup"]
  User --> Shortcut["Alt+Shift+S"]
  User --> Menu["Context menus"]
  User --> Dash["Dashboard (options page)"]
  Popup --> SW["Background service worker"]
  Shortcut --> SW
  Menu --> SW
  SW -->|"inject on user action"| Extractor["Content extractor"]
  Extractor -->|"public page metadata"| SW
  SW --> DB[("IndexedDB via Dexie")]
  Popup --> DB
  Dash --> DB
  Dash -.->|"thumbnail <img> URL"| CDN["Publisher image CDNs"]
```

Key ideas (details in [ARCHITECTURE.md](ARCHITECTURE.md)):

- Popup, dashboard, and the service worker share one extension origin and
  one Dexie database; UI reads are reactive (`useLiveQuery`) and writes go
  through typed services — components never query the database directly.
- The content extractor is injected **only when you save**, extracts
  metadata from the live page, and cannot touch the database; persistence
  is a separate, transactional step. Missing metadata never blocks saving.
- The shortcut flow cannot open the toolbar popup programmatically, so
  after a confirmed save it opens the dashboard’s tagging interface for
  that item instead.

## Installation

Prerequisites: [Node.js](https://nodejs.org/) 20+ (developed on Node 22) and
a Chromium-based browser with Manifest V3 support (Chrome or Edge).

```bash
git clone https://github.com/ejenprajapati/personal-video-library.git
cd personal-video-library
npm install
npm run build
```

Then load the production build as an unpacked extension:

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the generated `dist/` folder.

To develop with hot reload instead, run `npm run dev` and load the
extension from the development output the same way (see
[HANDOFF.md](HANDOFF.md) for a note about rebuilding the content extractor
during development).

## Usage

**Save a video**

- **Popup:** open a video page, click the toolbar icon, review the page
  info, and click **Save to library**. After saving, pick the suggested
  tags you want (they start selected) and click **Add selected tags**, or
  **Skip**. If the video is already saved, you’ll see “Already saved” with
  options to open it or refresh its extracted info.
- **Keyboard shortcut:** press `Alt + Shift + S` on a video page. The video
  saves first; a dashboard tab then opens with tag suggestions for it.
- **Context menu:** right-click a page or a link → “Save … to Personal
  Video Library”. Link saves store the actual link target.
- **Manual URL:** in the dashboard sidebar (“Add by URL”), paste any
  http/https link. No metadata permission is needed — the URL is saved
  with a derived title/source and can be organized right away.

**Organize**

- Browse by **All Saved**, automatic **source** groups, your
  **collections**, or **series** in the sidebar (collapsible on desktop;
  drawer on small screens).
- Open a card’s **Organize** panel to add/remove tags, accept suggested
  tags, toggle collections, or attach the item to a series with season/
  episode numbers.
- **Bulk delete:** in any section header click **Select**, tick items (or
  Select all for that section only), choose **Delete selected**, and
  confirm. Collections are never deleted when their items are.

**Theme**

- Use the **Light / Dark / System** selector at the top of the dashboard
  sidebar (or inside the mobile drawer). The choice is stored locally and
  applies to both the dashboard and the popup; System follows your OS
  color scheme live.

## Development

```bash
npm install        # install dependencies
npm run dev        # Vite + CRXJS development build with HMR
npm run typecheck  # strict TypeScript check (tsc --noEmit)
npm run lint       # ESLint
npm test           # Vitest unit/integration/component suite
npm run build      # production build into dist/ (CRXJS + content extractor)
```

The project is developed phase-by-phase (see
[DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)); each phase lands on its own
feature branch with typecheck, lint, tests, and a production build green
before merging. The current state of play is recorded in
[HANDOFF.md](HANDOFF.md).

## Data and privacy

- **Local-first:** your library (items, tags, collections, series,
  preferences) lives in the browser’s IndexedDB database
  (`personal-video-library`). Nothing is synced anywhere.
- **No accounts, no backend, no analytics or tracking.** The only network
  traffic the extension itself causes is your browser loading thumbnail
  *images* from publisher CDNs (e.g. `i.ytimg.com`) when cards render;
  thumbnail URLs are stored as strings — image bytes are never downloaded
  or kept by the extension.
- **Minimal permissions:** `activeTab` and `scripting` (used only when you
  invoke a save), plus `contextMenus`. There are no broad host permissions.
- **Backups:** export/restore is planned (Phase 4) but **not implemented
  yet** — until then, be aware that clearing the extension’s data or
  removing the extension deletes the local library.

## Project status

Implemented: Phases 1 (foundation & link saving), 2 (organization, smart
tags, duplicate detection), 2.1 (thumbnails, bulk deletion, save-time
tagging), 2.1.1 (shortcut tagging, responsive navigation, integrated into
`main`), and 2.2 (dark mode + this README) — see
[DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) for per-phase detail.

Not implemented yet (planned): global search/filtering and full metadata
editing with watch statuses and notes (Phase 3), JSON/CSV backup and
restore (Phase 4), and final production hardening (Phase 5).

## Roadmap

- **Phase 3 — Dashboard, search & filtering:** MiniSearch-powered global
  search, combined filters/sorting, grid/list views, full edit forms,
  watch statuses, notes.
- **Phase 4 — Backup:** versioned JSON export/import (merge & replace),
  CSV export, integrity-tested round-trips.
- **Phase 5 — Production readiness:** end-to-end verification, security/
  privacy review, performance at library scale, final documentation.

## License

No license has been specified yet. All rights reserved by the author for
now; a license may be added in a future commit.

## Contributing

This is currently a personal, phase-gated project: work happens on
`feature/phase-*` branches from `main`, each phase must keep
`npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`
green, and documentation (`HANDOFF.md` included) is updated with the code.
Issues and ideas are welcome via GitHub issues; larger changes are best
discussed first so they can be sequenced into the roadmap above.

## Acknowledgements

Built with [React](https://react.dev/),
[TypeScript](https://www.typescriptlang.org/),
[Vite](https://vite.dev/) and [CRXJS](https://crxjs.dev/) for the
extension build, [Tailwind CSS](https://tailwindcss.com/) with
[shadcn/ui](https://ui.shadcn.com/) components on
[Radix](https://www.radix-ui.com/) primitives and
[Lucide](https://lucide.dev/) icons, [Dexie.js](https://dexie.org/) for
IndexedDB, and [Vitest](https://vitest.dev/) with Testing Library for
tests. Project documentation lives in [SPEC.md](SPEC.md),
[ARCHITECTURE.md](ARCHITECTURE.md), and
[DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
