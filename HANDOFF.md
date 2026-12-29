# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-29 (Phase 2.2 completion)_

## Current development phase

**Phase 2.2 — Dark Mode and GitHub Project Documentation: complete,
pending user review.** Phase 3 has **not** started and must not start
without explicit authorization. Phases 1–2.1.1 remain complete and
integrated on `main` (see Git below); Phase 2.2 branched from that main.

### UI refinement (Phase 2.2 follow-up)

- Video cards now use CSS-grid equal-row sizing (`auto-rows-fr`) plus
  `h-full/flex-col`; every thumbnail has a fixed 16:9 wrapper and real
  and fallback images share `h-full w-full` sizing; titles clamp to 2
  lines and metadata/tags clamp before the `mt-auto` action row.
- Theme appearance changed from a 3-button segmented control to a
  compact native dropdown inside an expanded sidebar/drawer, with a
  Sun/Moon/Monitor icon, full 3-option list (Light/Dark/System), visible
  label, keyboard focus ring, and no overflow. The collapsed rail keeps
  three icon-only theme buttons with active state/tooltips.
- Collapsed rail spacing is adjusted with compact theme spacing, larger
  nav-group separation (5/2 spacing), consistent 72px icon alignment,
  and fixed-position rail tooltips to prevent sidebar clipping.

### Dark mode + README (Phase 2.2)

- **Theme system:** semantic tokens in `src/index.css` (`@theme` light
  values + `.dark` overrides: background `#16171b`, sidebar `#1b1c21`,
  card/popover `#202228`, soft-white `#e8eaed` text, muted `#9ea3ad`,
  subtle `#2e3038` borders; light palette unchanged). Components consume
  tokens only — remaining hardcoded status colors tokenized
  (`success`, `warning`, destructive tints, card/sidebar surfaces).
- **Preference:** `preferences.theme` (`light|dark|system`, absent =
  System; no migration). Both entry points `bootstrapTheme()` before
  first paint (no wrong-theme flash) and `useApplyTheme()` keeps the
  `<html class="dark">` synced with the shared liveQuery preference and
  live OS `prefers-color-scheme` changes — popup and dashboard always agree.
- **Selector:** Light (Sun) / Dark (Moon) / System (Monitor) segmented
  control at the top of the dashboard sidebar (icon stack in the rail,
  full control in the mobile drawer); `aria-pressed` active state.
- **README.md** at the repo root: verified features only (watch-status
  UI, notes, search, and backup explicitly listed as planned), supported-
  sites table, real stack from `package.json`, Mermaid architecture,
  install/usage/dev sections with actual commands, privacy model,
  status/roadmap from this plan, “no license specified yet”, screenshot
  placeholders as planned `docs/screenshots/` paths (no fake images).

## Git integration into main (2026-12-29)

All completed phases are now integrated into `main`. The feature branches
formed a single linear ancestry chain
(`8ef421b` initial → `c4b5925` Phase 0 docs → Phase 1 → Phase 2 → 2.1 →
2.1.1), so integration was a **fast-forward merge** of
`feature/phase-2.1.1-shortcut-tagging` into `main` — no squash, no rebase,
no force-push, no conflicts, every original commit preserved. Integrated
tip before this docs record: `c77be74`. Verified from `main` after the
merge: typecheck/lint clean, **90/90 tests**, production build succeeds,
manifest/entry points intact (79 files changed vs the original
`origin/main`). Feature branches remain on the remote untouched. Phase 3
should branch from this integrated `main` when authorized.

## Phase 2.1.1 implementation summary

- **Root cause:** the `commands.onCommand` handler saved the tab and
  returned silently on success (dashboard opened only on error). Chrome
  cannot reliably open the action popup programmatically from the worker,
  so the shortcut path had no tagging surface at all.
- **Fix:** on a confirmed `saved`/`duplicate` result the worker now opens
  the dashboard tagging page (`?itemId=…&tagging=1`). The banner reuses
  the shared `TagSuggestionPicker` (extracted from the popup) and the
  existing engine/services: suggestions pre-selected, deselectable,
  **Add selected tags** (origin `suggested`, tags reused) with success
  confirmation, **Skip**/Close leaving the item untouched. On genuine
  failure the existing save-error dashboard opens instead — never tagging.
  If tab creation fails, the catch in `openTaggingPage` keeps the saved
  item and its Organize-panel suggestions intact. Context-menu saves are
  unchanged and interaction-free. Popup/dashboard-manual tagging from
  Phase 2.1 is unchanged.

### Responsive navigation (Task B, same branch)

- One shared `sidebarContent(collapsed, inDrawer)` render feeds both the
  desktop aside and the mobile drawer — no duplicated navigation logic,
  and all existing destinations/forms (sources, collections CRUD, series,
  Add by URL) work identically in both.
- **Breakpoints (`src/hooks/useMediaQuery.ts`):** ≥1280px expanded sidebar
  by default; 1024–1279px auto-compact rail when no explicit preference;
  <1024px no permanent sidebar — sticky mobile header with hamburger and a
  slide-in drawer (288px, overlay, outside-click/Escape close with focus
  restored to the hamburger, body scroll locked, always starts closed).
- **Desktop collapse:** toggle in the sidebar header switches expanded
  (256px, labels+counts) ↔ icon rail (72px; aria-labelled icons, hover/
  focus tooltips, selected highlight, Add-by-URL icon expands the rail).
  Preference persists in the existing preferences record
  (`sidebarCollapsed`, optional field — no migration) via a read-only
  liveQuery (`queryPreferences`), so it survives reloads.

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
| `npm test` | ✅ **22 files, 104 tests passed** — all Phase 2.1/2.1.1 suites plus theme tests: resolution matrix (light/dark/system/absent), preference persistence, selector interaction, dashboard application (stored Light beats dark OS, Dark click applies + persists, System follows live OS changes), pre-paint bootstrap, popup applying the shared Dark preference |
| `npm run build` | ✅ CRXJS + content IIFE builds succeed; compiled CSS verified: utilities emit `var(--color-*)` and `.dark` overrides are present |
| Real browser UI-refinement pass (Edge CDP) | ✅ 1440px card row: 368×693.375 px cards equal height; 342×192.375 px thumbnails exact 16:9 (1.7778); dropdown fit 231px inside sidebar, 255px inside mobile drawer; no horizontal overflow. Collapsed rail and fixed tooltip were also implemented for focus/hover. |
| Real browser theme pass (Edge CDP) | ✅ Headless Edge defaulted to a dark OS scheme → System rendered dark (`rgb(22,23,27)` bg / `rgb(232,234,237)` text, `color-scheme: dark`); Dark persisted across reload; Light restored `rgb(255,255,255)`/`rgb(17,24,39)` exactly |
| Real browser (Edge/Chromium MV3 via CDP) | ✅ Manual YouTube save rendered `i.ytimg.com/vi/<id>/hqdefault.jpg`; bulk-select 1 → dialog Cancel left count=1 → confirm deleted (count=0) → reload showed empty state. Responsive pass: desktop aside 256px → collapse 72px → **still 72px after reload**; at 390px the desktop aside is `display:none`, drawer opened at 288px with scroll locked, outside-click and Escape both closed it (overflow restored), and `scrollWidth == innerWidth` (no horizontal overflow). Phase 2.1.1 shortcut: CDP-synthesized and OS-level SendKeys Alt+Shift+S attempts did **not** reach the browser accelerator in this environment (no tagging tab) — the command path is covered by the worker-listener tests above; the physical keypress remains a manual Chrome check |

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
- Phase 2.1.1: `src/background/service-worker.ts` (shortcut → tagging page),
  `src/background/savePipeline.ts` (`openTaggingPage`),
  `src/dashboard/SaveTaggingBanner.tsx` (+tests), shared
  `src/components/TagSuggestionPicker.tsx` (popup refactored onto it),
  dashboard `tagging=1` deep-link handling, new
  `src/background/serviceWorker.test.ts`.
- Responsive navigation: `src/hooks/useMediaQuery.ts`,
  `src/dashboard/DashboardApp.tsx` (shared `sidebarContent`, desktop
  rail/drawer containers, mobile header), `src/db/services/preferences.ts`
  + `src/types/entities.ts` (`sidebarCollapsed`), `src/index.css`
  (drawer animation), new `src/dashboard/DashboardApp.nav.test.tsx`.
- Phase 2.2: `src/index.css` (dark tokens), `src/utils/theme.ts` (+tests),
  `src/hooks/useTheme.ts` (bootstrap + live apply), `src/components/ThemeSelector.tsx`
  (+tests), theme field in preferences/entity, tokenized status colors in
  popup/dashboard/banner, pre-paint bootstrap in both `main.tsx`,
  new `src/dashboard/DashboardApp.theme.test.tsx`, root `README.md`.
- Docs: `DEVELOPMENT_PLAN.md` (Phase 2.1/2.1.1 sections), `ARCHITECTURE.md`
  and `SPEC.md` (shortcut tagging flow), this `HANDOFF.md`.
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
5. (2.1.1) Shortcut tagging reuses the **dashboard page** (`?tagging=1`)
   instead of a new extension page or `chrome.action.openPopup()`:
   already-registered options entry, no new manifest surface, and the
   banner is dismissed without ever touching the persisted item.
6. (2.1.1 Task B) Responsive states are **derived, not duplicated**:
   one sidebar render parameterized by collapsed/drawer; the collapsed
   preference is tri-state in effect (explicit true/false wins, unset
   auto-compacts only in the 1024–1279px band); drawer-open is pure
   session state, never persisted.

## Git

- **Current branch: `feature/phase-2.2-dark-mode-readme`** (from integrated
  `main` at `4492d95`). Phase 2.2 commits: `f0e4ecc` dark themes,
  `5596508` README/docs, `8aeea26` card/theme/rail refinements + this
  docs commit. (`main` itself holds everything through Phase 2.1.1 plus
  the integration docs commit `4492d95`.)
- Feature branches (all retained, none deleted): `feature/phase-1-foundation`
  (`2e8778f`) · `feature/phase-2-organization` (`5187cc7`) ·
  `feature/phase-2.1-library-ux` (`015d562`) ·
  `feature/phase-2.1.1-shortcut-tagging` (`c77be74`, same tip as integrated main).
- Phase commits on main: `8c19f93` Phase 1 · `5337de0` Phase 2 ·
  `30401aa`/`426885f`/`b4832ce` Phase 2.1 ·
  `55420a3` shortcut tagging · `1ede57e` responsive navigation.
- Push status: `main` integrated/pushed previously (`4492d95`); this
  Phase 2.2 branch is pushed after its docs commit and verified via
  `ls-remote`; prompt pack git-ignored/unstaged.

## Known limitations

- Popup save-time tagging, extractor injection, and the **Alt+Shift+S
  keypress itself** need the manual Chrome GUI pass (above) — automated
  CDP/SendKeys attempts could not deliver the browser accelerator in this
  environment (worker-listener tests cover the handler logic itself).
  Context-menu saves intentionally remain interaction-free.
- Derived thumbnails cover YouTube only; other sites without og:image/
  JSON-LD thumbnails show the source placeholder (correct fallback).
- Bulk selection operates on the currently rendered section list (no
  cross-section picking) by design.
- Responsive pixel behavior (overflow, drawer animation smoothness) is
  only partly automatable: jsdom tests assert structure/ARIA/state and
  Edge CDP verified widths/scroll-lock; a visual pass at ~360px in
  Chrome is still recommended. Same for dark-mode visual polish:
  contrast was verified by token values + computed styles in Edge CDP,
  not by eye in branded Chrome.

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
6. On a video page press **Alt+Shift+S** → video saves, then a dashboard
   tab opens with the tagging banner → deselect one chip → Add selected
   tags → confirm in Organize; repeat with Skip/Close (item remains);
   press it again on the same page (duplicate → tagging opens for the
   existing item, no second copy).
7. Resize the dashboard: wide → collapse the sidebar (icon rail, hover
   tooltips) and reload (preference persists); ~1100px → auto-compact;
   tablet/phone widths → hamburger drawer (navigate, outside-click,
   Escape) with no horizontal overflow.
8. Theme: in the sidebar selector choose Dark (check popup + cards +
   dialogs), reload pages (persisted, no flash), try System while
   toggling the OS theme, then back to Light.

## Recommended next steps

1. User reviews Phase 2.2 (merge `feature/phase-2.2-dark-mode-readme`
   into `main` when approved) + does the manual Chrome pass above.
2. On explicit authorization only: Phase 3 (complete dashboard, MiniSearch
   search, filters/sorting, full editing incl. tag rename UI, watch
   statuses, notes) on `feature/phase-3-dashboard`, branched from `main`.
