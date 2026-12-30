# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-30 (Phase 6 GitHub Release v1.0.0 packaging)_

## Current development phase

**Phase 6 — GitHub Release v1.0.0 Build and Distribution Packaging: package
prepared locally (not pushed, not published).** Awaiting user approval to
push, merge, tag, and publish the GitHub Release.

### Phase 6 release packaging summary

- Bumped extension version from `0.1.0` to `1.0.0` in
  [package.json](package.json) and [manifest.config.ts](manifest.config.ts).
- Added zero-dependency packaging script
  [scripts/release-package.mjs](scripts/release-package.mjs) (`npm run release:package`):
  - Runs `npm run build`
  - Validates `dist/manifest.json` (MV3, version match, minimal permissions
    `activeTab`, `scripting`, `contextMenus`, no `host_permissions`), all
    referenced assets + `content/extractor.js`, HTML local refs, and absence
    of dev/secret files
  - Builds `release/Personal-Video-Library-v1.0.0.zip` with cross-platform
    `/` entry paths and `manifest.json` at the root
  - Extracts to a temp folder and independently re-validates the ZIP
- Release artifact generated locally (git-ignored via `release/` and `*.zip`):
  - Path: `release/Personal-Video-Library-v1.0.0.zip`
  - Size: `181689 bytes (177.4 KB)`
  - Entries: `20` files (`manifest.json` at ZIP root)
- Added **Install from GitHub Releases**, update steps, and troubleshooting
  to [README.md](README.md); drafted release notes in
  [RELEASE_NOTES_v1.0.0.md](RELEASE_NOTES_v1.0.0.md); updated
  [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).
- Updated [eslint.config.js](eslint.config.js) to ignore `release` and set
  Node globals for `scripts/**/*.mjs`.
- Manual Chrome GUI Load-unpacked verification of the extracted ZIP remains
  a manual step before publishing.

### Phase 5 audit, fixes, and final verification

- **Security & permissions audit:**
  - Verified minimal MV3 permissions (`activeTab`, `scripting`, `contextMenus`);
    no `host_permissions`, no manifest `content_scripts`, no remote code.
  - Confirmed zero `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`,
    `eval`, `new Function`, `dangerouslySetInnerHTML`, `TODO`, `FIXME`, or
    `console.log` in production source.
  - Standardized `rel="noopener noreferrer"` on external links across
    [SavedItemListView.tsx](src/dashboard/SavedItemListView.tsx),
    [DashboardApp.tsx](src/dashboard/DashboardApp.tsx), and
    [PopupApp.tsx](src/popup/PopupApp.tsx).
- **Defects fixed:**
  - Fixed list-view watch status formatting (`want to-watch` → `want to watch`
    via `replaceAll('-', ' ')` in `SavedItemListView.tsx`).
  - Added startup DB-open / downgrade (`VersionError`) handling using
    [DatabaseErrorFallback.tsx](src/components/DatabaseErrorFallback.tsx) +
    [dbError.ts](src/utils/dbError.ts) in both `src/dashboard/main.tsx` and
    `src/popup/main.tsx` (`DATABASE_SCHEMA.md` §9).
- **Testing & documentation:**
  - Added end-to-end 15-step user journey + `VersionError` fallback test in
    [src/services/journey.test.ts](src/services/journey.test.ts).
  - Updated [README.md](README.md), [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md),
    and [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) to match shipped reality.

### Phase 4 backup, export, and restoration

- Backup format **v2** ([src/types/backup.ts](src/types/backup.ts)) matching
  Dexie v3: exports `items` (with `libraryId` and classification metadata),
  `collections`, `tags`, `series`, `itemTags`, `itemCollections`,
  `libraries`, `savedViews`, and `preferences` with ISO-8601 timestamps and
  deterministic ordering. Legacy **v1** JSON backups remain importable
  (built-in libraries and system views seeded during validation).
- Added read-only [src/db/services/integrity.ts](src/db/services/integrity.ts)
  (`integrityCheck`) reporting orphans, dangling `seriesId`/`libraryId`
  references, orphan episode fields, duplicate names, and mismatched
  `normalisedUrl` values.
- Implemented [src/services/backup/](src/services/backup/):
  - `validate.ts`: full pre-import schema, URL safety, enum, recomputed
    `normalisedUrl`, and relationship validation matrix (zero writes on error).
  - `backupService.ts`: deterministic JSON export, read-only overlap
    preview, atomic single-transaction `merge` (default; skips duplicate URLs,
    reuses matching records, remaps IDs, preserves preferences) and `replace`
    (with rollback on failure; rejects intra-file duplicate URLs).
  - `csv.ts`: RFC-4180 CSV inventory export with UTF-8 BOM, CRLF endings,
    `; ` multi-values, `library_name`, `series_title`, and ISO-8601 dates.
  - `download.ts`: client-side file download helper.
- Added optional `lastExportedAt?: number` on `UserPreferences` /
  `PreferencesPatch` (no schema migration).
- Added [src/dashboard/BackupDialog.tsx](src/dashboard/BackupDialog.tsx)
  wired into the dashboard sidebar (expanded, collapsed icon rail tooltip,
  and mobile drawer): Export JSON, Export CSV, last-export timestamp, file
  import preview, error/warning display, Merge default, typed `REPLACE`
  confirmation, and post-import summary report.
- Also landed sidebar navigation filter-reset fix (`4fb0a6f`, merged via
  PR #7 before Phase 4 branched off `main`).

### Subphase 3.4.6 save-workflow integration and final verification

- Upgraded [src/popup/PopupApp.tsx](src/popup/PopupApp.tsx) and
  [src/dashboard/SaveTaggingBanner.tsx](src/dashboard/SaveTaggingBanner.tsx)
  to assign primary **Library** records (built-in or custom) via
  `assignItemToLibrary` instead of legacy `reclassifyItem`:
  - Low-confidence new saves display a `Primary library` selector defaulted
    to the classifier-mapped `item.libraryId` (with fallback options before
    `useLibraries` resolves and idempotent seeding on confirm). Untouched
    Confirm persists the displayed selection as `classificationSource: 'user'`.
    Series-detach confirmation and dedicated error messaging are preserved.
  - Confident new saves expose a compact inline `Primary library` selector
    + `Move` / `Move to library` control so users can explicitly move a
    freshly saved item into a custom library immediately.
- Verified duplicate save handling across all four entry points (Popup,
  Alt+Shift+S, context-menu page/link, dashboard manual save): each shows
  `"Already in your library."`, offers opening the existing item, creates no
  second record, renders no tag suggestions or library/classification prompts,
  and does not overwrite existing metadata, tags, or watch status.
- Verified `refreshItemMetadata` preserves explicit custom `libraryId`
  assignments (`classificationSource: 'user'`) via a new test in
  [src/db/services/items.classification.test.ts](src/db/services/items.classification.test.ts).
- Updated [src/popup/PopupApp.test.tsx](src/popup/PopupApp.test.tsx) (7
  tests, incl. custom library confirmation) and
  [src/dashboard/SaveTaggingBanner.test.tsx](src/dashboard/SaveTaggingBanner.test.tsx)
  (7 tests, incl. custom library confirmation and series-detach cancel).
- Also landed toolbar date-row alignment fix (`d976278`) keeping `From` /
  `To` labels inline with `h-9` date inputs and matching `Save view` height.

### Subphase 3.4.5 library and saved-view management UI

- Extended [src/db/services/libraries.ts](src/db/services/libraries.ts):
  - `updateCustomLibrary` updates name (case-insensitive uniqueness check),
    description, and `builtinType` (blocks built-ins and rejects changing
    to a non-series classification while series items reside in the library;
    keeps `items[].contentType` synced when valid).
  - `reorderLibraries` persists sequential `sortOrder` values inside one
    transaction.
  - `deleteCustomLibrary` now also strips stale `filters.libraryId`
    references from `savedViews` transactionally while moving items to the
    explicit destination (never deleting items).
- Added `useLibrariesWithCounts` and `useSavedViews` hooks in
  [src/hooks/useItems.ts](src/hooks/useItems.ts).
- Added [src/dashboard/ManageLibrariesDialog.tsx](src/dashboard/ManageLibrariesDialog.tsx):
  - Create custom libraries with name, base classification (`builtinType`),
    and optional description (explicit membership only).
  - Rename built-in libraries (preserving stable IDs and assignments) and
    edit custom libraries (name, description, base classification).
  - Reorder libraries (`Move up` / `Move down`).
  - Hide/restore libraries; `Uncategorized` remains accessible in
    management with no Hide or Delete actions.
  - Delete custom libraries via inline confirmation showing the exact item
    count to move and requiring an explicit destination (`Uncategorized` or
    another library). Uses `mutedDestructive` icon-only delete styling.
- Added [src/dashboard/ManageViewsDialog.tsx](src/dashboard/ManageViewsDialog.tsx):
  - Create/edit custom views with primary library, source, collection, tag,
    watch status, archived status, date range, search query, and sorting,
    plus one-click `Use current filters` pre-fill.
  - Rename and delete custom views (confirmation; items untouched).
  - Hide and restore system views (no delete option).
- Wired into [src/dashboard/DashboardApp.tsx](src/dashboard/DashboardApp.tsx):
  - Replaced the hardcoded `Library views` sidebar list with live rows from
    `useSavedViews(true)` (applying filters, query, and sort cleanly and
    highlighting the active view).
  - Added `Manage libraries` and `Manage views` triggers in sidebar headers
    and a `Save view` button in the toolbar.

### Subphase 3.4.4 primary-library integration

- Base commit `f18e3db` (OpenCode) plus follow-up completion fixes:
  - Search snapshot (`useLibrarySnapshot.ts`) reads `db.libraries` and
    attaches the item's `Library` record; MiniSearch indexes `library`
    (`name` + `builtinType`, boost `3`) and `applyLibraryFilters` filters
    strictly by primary `libraryId`.
  - Dashboard sidebar library rows are data-driven via `useLibraries(true)`
    (visible, excluding `library-uncategorized`), show live item counts
    resolved by `effectiveLibraryId`, and filter by `libraryId`.
  - Dashboard toolbar filter (`Filter library`) lists libraries by stable
    ID (showing `Uncategorized` only while actively filtered to it).
  - Grid cards, list view (`SavedItemListView`), and the `OrganizeDialog`
    subtitle resolve displayed library names from library records by stable
    ID rather than raw `contentType`.
  - `EditSavedItemDialog` and `OrganizeDialog` expose primary-library
    selectors backed by `assignItemToLibrary` with series-detach
    confirmation preserved; default libraries/views seed idempotently on
    mount (`ensureDefaultLibrariesAndViews`).
  - Added regression test coverage in `librarySearch.test.ts` (strict
    `libraryId` filtering and custom library name search) and
    `OrganizePanel.test.tsx` (resolved library name subtitle), and fixed an
    async `useLiveQuery` race in `DashboardApp.nav.test.tsx` (awaiting
    `findByRole('button', { name: 'YouTube' })` after collapsing the rail).
  - **Known open issue flagged from Subphase 3.4.3 (not modified here):**
    in `src/db/database.ts` v3 migration and `builtinLibraryIdForType`,
    missing/`other`/unknown `contentType` values currently map to
    `library-bookmark` rather than `library-uncategorized` (Section 12 of
    the master brief). Requires separate approval if changing the v3
    migration before 3.4.5/3.4.6.
  - **Minor note:** `OrganizePanel.tsx` displays `currentLibraryName` from
    `libraries` (fixed in this pass); `All Saved` navigation retains the
    existing Phase 3 filter-composition behavior (does not automatically
    clear `filters.libraryId`).

### Subphase 3.4.3 schema/services

- Dexie v3 adds `libraries`/`savedViews` (stable IDs; built-ins seeded in
  migration + lazily for fresh DBs) and backfills every item’s primary
  `libraryId` from legacy `contentType` (`other` → bookmark). Item IDs and
  joins preserved; `contentType` remains as the denormalised effective type
  kept in sync by services.
- `libraries` service: idempotent seeding, custom create (unique
  case-insensitive names), rename (stable ID), hide/restore built-ins
  (Uncategorized cannot be hidden), counts, and custom deletion requiring an
  explicit destination (Uncategorized or another library) in one transaction
  — items are moved, never deleted.
- `assignItemToLibrary` moves the primary library, marks explicit user
  choice, and requires confirmation to detach from a series; refresh never
  overwrites a user library.
- `savedViews` service: system seeds (recent/want/watching/completed/
  archived), custom CRUD with filter validation; system delete hides,
  custom delete removes only the definition. Collection/tag deletion strips
  stale view filters transactionally.
- UI integration of libraries/views is Subphase 3.4.4/3.4.5 by design.

### Subphase 3.4.2 layout

- Optional preferences `cardSize` (`small|medium|large`, default medium)
  and `maxColumns` (2–6, default 4) persist via the existing preferences
  record; no migration.
- Layout Settings popover sits beside grid/list controls.
- Responsive literal grid class maps cap columns by viewport: 1 on small,
  2 from tablet, 3 at lg, then up to the user maximum at xl/2xl. Card size
  changes grid gap, card padding and title scale while thumbnails remain
  fixed 16:9 and list mode is unaffected.
- Added muted destructive button treatment for item/list/bulk/confirm and
  sidebar delete actions; deletion logic/confirmations unchanged.
- Follow-up correction: the card action row used `flex-wrap` with standard
  button padding, so the icon-only Delete wrapped under Edit at desktop
  card widths. The row is now a single `flex-nowrap` container with
  compact `px-2` Open/Organize/Edit buttons and the 32px Delete icon
  immediately after Edit; list actions are explicitly nowrap too.
  Verified visually in Edge (1440px, dark): Open | Organize | Edit | trash
  on one row, no overflow.
- Footer correction: actions now use `space-between` — Open/Organize/Edit
  grouped left (labels hide via container query below 19.5rem card width
  so 5–6 column layouts fit), icon-only Delete anchored bottom-right via
  the card flex column + `mt-auto`. Edge-verified at 1440px: Delete after
  Edit on every row, right gap = card padding, no overflow.
The approved remaining sequence is 3.4.2 card preferences → 3.4.3 schema v3
libraries/views services → 3.4.4 primary-library integration/UI →
3.4.5 library/view sidebar UI → 3.4.6 save-workflow integration/final
verification. Custom libraries will be genuine primary classifications
with stable IDs (built-ins seeded; custom = UUID + associated builtin base
type); items have one `libraryId`; collections remain separate m2m;
built-ins are renameable/hideable (restorable), Uncategorized is a hidden
stable system library that cannot be deleted, and custom-library deletion
requires an explicit destination (Uncategorized or another library) in a
transaction — items are never deleted.

### Subphase 3.4.2 corrections (card actions + duplicate handling)

- Card/list Delete is now icon-only (trash), muted-red token styling in
  both themes (dark: `#3B2024` bg / `#F0A0A8` fg / `#63343B` border /
  `#51272D` hover via `destructive-muted-*` tokens; light values derive
  from the existing destructive color), with `title="Delete"` tooltip and
  accessible label. Confirmation behaviour unchanged.
- Root cause of inconsistent duplicates: the keyboard handler opened the
  tagging page for **both** `saved` and `duplicate` results and the banner
  always rendered the new-save suggestion UI; popup also rendered
  suggestions/classification for duplicates. All entry points now share
  the same service result: duplicates show “Already in your library.” with
  an Open-existing action and **no** tag suggestions, classification
  prompt, metadata overwrite, or second record. Context-menu uncertain
  *new* saves still open confirmation; duplicates open the already-saved
  dashboard page. Manual duplicates no longer auto-open Organize.

### Subphase 3.4.1 root cause and fix

- Root cause: `SaveTaggingBanner` displayed the suggested type via a
  fallback (`classificationChoice ?? suggestedType`) but Confirm guarded on
  the raw nullable state, so accepting the untouched suggestion was a no-op.
  It also passed `Boolean(seriesId)` as detach confirmation, bypassing
  series protection, and classification errors were written to tag-error
  state that is not rendered in the no-suggestions branch.
- Fix: Confirm now uses the effective displayed choice, asks for explicit
  series-detach confirmation only when the target type is incompatible,
  passes that explicit boolean to `reclassifyItem`, and renders a dedicated
  classification error. Popup fallback now also normalises legacy `other`
  to `bookmark` and surfaces reclassification failures instead of swallowing.
- Regression tests: untouched Confirm applies suggested type as
  `classificationSource:'user'` in banner and popup; changed selection wins;
  cancelling series detachment preserves type + relationship.

## Phase 3.3 implementation summary

- Replaced inline card expansion with a reusable fixed, scrollable
  `OrganizeDialog` / `OrganizePanel` receiving one selected item.
- The dialog has item summary, tags, collections, series, season/episode
  controls, close/Escape/outside-close behavior and full theme support.
- Added reusable `TagEditor`: Enter/add, trim, remove pending chips,
  case-insensitive pending duplicate detection, existing-tag reuse display,
  suggested-tag toggle chips and manual-tag pending chips.
- Popup and SaveTaggingBanner reuse `TagEditor`; confirmation applies selected
  smart suggestions and pending manual tags together, with no unused tag
  records on Skip and existing `assignTagByName/getOrCreateTag` semantics.

## Implementation summary

- A low-confidence classified item is saved first, then a compact
  extension-owned confirmation is shown (popup inline or dashboard banner).
- Options: Video, Movie, TV Series, Anime, Playlist, Bookmark/Other.
- Popup shows title/source/type choice inline after persistence; Confirm
  reclassifies, Cancel closes the confirmation without deleting the item.
- Keyboard shortcuts open the existing dashboard tagging page; it now also
  contains the low-confidence classification chooser alongside tags.
- Context-menu page/link saves remain interaction-free for confident
  classifications; low-confidence saves open the dashboard confirmation
  page after persistence instead of silently bookmarking.
- Manual URL saves use low-confidence bookmark hints until the dashboard
  post-save confirmation is completed.
- Every persisted item now records `classificationSource: 'auto' | 'user'`
  (optional field; no migration). Reclassification sets `'user'`.
- Duplicate metadata refresh preserves an existing explicit user type and
  never auto-overwrites it. Automatic refresh may still update other
  extracted fields/thumbnails.
- Content confirmation and tag selection share the save-first pattern,
  preserve metadata, and avoid duplicate records through the existing
  normalised URL unique index.

## Verification

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npm run lint` | ✅ clean |
| `npm test` | ✅ **40 files, 195 tests passed** (Phase 5: full 15-step end-to-end journey test + `VersionError` fallback check; ESLint 0 errors, 0 warnings) |
| `npm run release:package` | ✅ **`release/Personal-Video-Library-v1.0.0.zip` — 20 entries, `manifest.json` at root, 181689 bytes (177.4 KB)** |
| Manual Chrome | Not performed; manual steps below |

## Files changed

- `src/types/entities.ts` — optional classification source + metadata fields.
- `src/db/services/items.ts` — user-source reclassification, save defaults,
  refresh preservation.
- `src/popup/PopupApp.tsx` — inline low-confidence type confirmation.
- `src/dashboard/SaveTaggingBanner.tsx` — combined tag/type confirmation.
- `src/background/savePipeline.ts`, `service-worker.ts` — uncertain
  context-menu/page/link confirmation after persistence.
- Tests: service-worker context behavior, low-confidence save, explicit
  user choice through refresh, series-detach confirmation.

## Known limitations

- Context-menu low-confidence confirmation opens a dashboard tab (the only
  reliable MV3 approach); it does not open Chrome's action popup.
- Popup cancellation closes the inline confirmation but leaves the already
  saved item (consistent with save-first semantics). It does not delete or
  silently change a successful save.
- Real GoPlay/KissKH layout verification remains manual.

## Manual Chrome testing

1. Save a confident YouTube watch/playlist: no type dialog.
2. Save an ordinary unknown article/Gmail URL: confirm the type-choice UI
   appears after persistence; Confirm sets the type, Cancel closes without
   deleting the saved item.
3. Repeat from Alt+Shift+S, context menu and manual URL entry.
4. Reclassify a saved item through Edit, refresh/close/reopen, verify the
   explicit choice survives refresh.
5. Repeat duplicate saves and verify no second item appears.
   Every entry point (popup, Alt+Shift+S, context menu, manual) must say
   “Already in your library.” with no tag suggestions and no second record;
   card/list Delete is a trash-icon-only muted-red button (tooltip “Delete”).
6. On an uncertain save, click Confirm **without touching the dropdown**
   (accepting the displayed suggestion) and verify the type is recorded
   as an explicit user choice; then try changing the type first and
   confirming again duplicates nothing. On a series episode, cancel the
   detach prompt and verify type + series are unchanged.

## Git

- Branch: `feature/phase-6-github-release` (branched from
  `feature/phase-5-production` at `3603be2`, which is pushed to `origin`).
- Push status: **committed locally only — not pushed**; GitHub Release not
  created or published (awaiting explicit approval).
