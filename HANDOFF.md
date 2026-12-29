# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-29 (Phase 2.1 completion)_

## Current development phase

**Phase 2.1 — UX Completion and Library Management: complete, pending user
review.** Phase 3 has **not** started and must not start without explicit
authorization. Phases 1–2 remain complete (see Git below).

## Phase 2.1 implementation summary

### A. Video thumbnails (fixed)

Root causes found: the YouTube provider never filled a missing thumbnail;
manual/link saves got no thumbnail fallback; cards rendered the source
placeholder whenever the DB field was empty and showed broken images when
a URL failed (no `onError` fallback).

- `youtubeThumbnailUrl()` derives `https://i.ytimg.com/vi/<id>/hqdefault.jpg`
  for watch/shorts/live/youtu.be IDs (pure string derivation, no fetch).
  The provider gap-fills only — page JSON-LD/OG thumbnails still win.
- `saveItem` persists the derived URL when no extracted thumbnail exists
  (covers manual and context-menu link saves). Existing field, **no schema
  migration**, no bytes downloaded/stored, no new permissions.
- New `ItemThumbnail` component: stored URL → derived YouTube URL →
  source-initial placeholder, with `onError` → placeholder and a constant
  aspect-ratio box (no layout shift). Existing records with missing
  thumbnails display correctly immediately — no DB writes, no user data
  touched. Popup recent items use the same derivation.

### B. Bulk selection and deletion

- Section header gained **Select** (never in the sidebar; sources are
  derived groupings, not deletable entities). Selection mode shows card
  checkboxes, a Select all/Deselect all checkbox, a live `N selected`
  count, and **Delete selected** (rendered only when N ≥ 1). Header
  **Cancel** exits selection mode without deleting.
- Scope is strictly the displayed section (source/collection/series/all):
  selection state is keyed by section, so switching sections derives an
  empty selection, and stale IDs are pruned by construction.
- Confirmation is a modal alertdialog; its Cancel leaves all data
  untouched. Confirming runs the new transactional `deleteItems` service
  (single Dexie rw transaction): items + itemTags/itemCollections joins
  deleted, collections/tags/series rows preserved, unrelated items
  untouched. Emptying a source removes it naturally (derived); emptying a
  collection leaves it intact and empty. Single-item delete now delegates
  to the same service.

### C. Save-time smart-tag selection

- Popup: after the item is **persisted**, suggestions render as
  pre-selected toggle chips (checked = included). **Add selected tags**
  applies the selection with origin `suggested` (existing tag rows reused,
  no duplicates) and shows an “Added tags: …” confirmation; **Skip**
  dismisses tagging for that save. No suggestions → no tagging UI.
  Tagging errors never affect the saved item (explicit copy + retry via
  Organize). Closing the popup mid-tagging loses nothing — suggestions
  remain available in the dashboard Organize panel.
- Dashboard manual saves auto-open the Organize panel for the new item
  (suggestions accept/dismiss there). Keyboard/context-menu saves stay
  interaction-free by design. Duplicate/refresh semantics unchanged:
  no second item, refresh preserves notes/tags/watch status, suggestions
  are never auto-applied.

### D. Integration

Existing navigation, grouping, design tokens/components, and layouts are
preserved; no new dependencies were added.

## Verification (actually executed 2026-12-29)

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npm run lint` | ✅ clean |
| `npm test` | ✅ **15 files, 77 tests passed** — thumbnail extraction (derived/preferred-OG), `ItemThumbnail` render/onError fallback, manual-save thumbnail persistence; bulk service (multi-delete, joins, survivors) + dashboard component tests (source-scoped select-all, dialog cancel safety, collection-scoped deletion with collection intact); popup tagging (select/deselect/add-only-selected, Skip preserves item, no-suggestions hides UI), dashboard manual-save auto-open + suggestions |
| `npm run build` | ✅ CRXJS + content IIFE builds succeed |
| Real browser (Edge/Chromium MV3 via CDP) | ✅ Manual YouTube save rendered `i.ytimg.com/vi/<id>/hqdefault.jpg`; bulk-select 1 → dialog Cancel left count=1 → confirm deleted (count=0) → reload showed empty state |

No feature is claimed verified in branded Google Chrome: popup invocation
(`activeTab` grant + extractor injection + new tag chips) still wants the
manual Chrome GUI pass carried over from Phases 1–2 (load `dist/`
unpacked via `chrome://extensions`).

## Files changed (Phase 2.1)

- Thumbnails: `src/services/metadata/providers/youtube.ts`,
  `src/db/services/items.ts` (fallback + `deleteItems`), `src/components/ItemThumbnail.tsx` (+tests),
  dashboard/popup thumbnail rendering, extractor/items tests.
- Bulk deletion: `src/dashboard/DashboardApp.tsx` (selection mode, toolbar,
  dialog), `src/db/services/items.ts` (`deleteItems`), tests in
  `items.test.ts` + new `DashboardApp.bulk.test.tsx`.
- Save-time tagging: `src/popup/PopupApp.tsx` (multi-select chips,
  Add/Skip/confirmation), manual-save auto-open in `DashboardApp.tsx`,
  new `src/popup/PopupApp.test.tsx`, extended `DashboardApp.test.tsx`.
- Docs: `DEVELOPMENT_PLAN.md` (Phase 2.1 section), this `HANDOFF.md`.
  No schema, permission, or dependency changes.

## Architectural decisions (Phase 2.1)

1. YouTube thumbnail derivation lives in the YouTube provider module and
   is a **gap-fill only** — page metadata always wins; `hqdefault` chosen
   because it exists for every public video.
2. Existing-record thumbnails are fixed at **render time** (derived URL),
   not by a DB backfill — zero risk to user data; explicit Refresh remains
   the only write path.
3. Bulk selection state is **scope-keyed derived state** (no effect reset):
   switching sections or deleting elsewhere can never leak stale picks.
4. Popup tagging defaults to **all suggestions pre-selected** but applies
   nothing until **Add selected tags** is clicked — acceptance is the click.

## Git

- Branch: `feature/phase-2.1-library-ux` (from `feature/phase-2-organization`)
- Commits: `30401aa` fix thumbnails · `426885f` bulk deletion ·
  `b4832ce` save-time tagging · docs commit recording these hashes.
- Push status: this branch is pushed to `origin` after the docs commit;
  the phase report records the verified `ls-remote` result. Remote `main`
  untouched; prompt pack git-ignored/unstaged.

## Known limitations

- Popup save-time tagging and extractor injection need the manual Chrome
  GUI pass (above); keyboard/context-menu saves intentionally have no
  tagging UI — suggestions wait in the Organize panel.
- Derived thumbnails cover YouTube only; other sites without og:image/
  JSON-LD thumbnails show the source placeholder (correct fallback).
- Bulk selection operates on the currently rendered section list (no
  cross-section picking) by design.

## Manual browser testing instructions

1. `npm run build`, load `dist/` unpacked in `chrome://extensions`
   (developer mode) or Edge.
2. Save a YouTube video from the popup → confirm the real thumbnail in
   the dashboard and try Refresh on a duplicate.
3. In a source section: Select → check one → Delete selected → Cancel
   (item remains) → Delete again → Delete permanently (gone; reload).
4. Repeat Select-all inside a collection; confirm the collection remains.
5. Popup-save a tutorial video → deselect one chip → Add selected tags →
   confirm only selected tags appear in Organize with suggested origin;
   repeat with Skip.

## Recommended next steps

1. User reviews Phase 2.1 + does the manual Chrome pass above.
2. On explicit authorization only: Phase 3 (complete dashboard, MiniSearch
   search, filters/sorting, full editing incl. tag rename UI, watch
   statuses, notes) on `feature/phase-3-dashboard`.
