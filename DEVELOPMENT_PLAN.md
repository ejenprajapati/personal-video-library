# DEVELOPMENT_PLAN — Personal Video Library Browser Extension

| Field | Value |
|---|---|
| Status | Phase 0 complete (this document); **Phases 1–5 not started — awaiting user approval** |
| Date | 2026-12-28 |
| Companion docs | `SPEC.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md` |
| Source prompts | `video_library_agent_prompts/00…07` (private; never committed — see §2) |

## 1. Roadmap and status

| Phase | Name | Status | Gate to enter |
|---|---|---|---|
| 0 | Planning and Architecture | ✅ Complete — docs committed locally on `main` (`c4b5925`, not pushed directly; carried by the Phase 1 feature branch) | — (done) |
| 1 | Foundation and Link Saving | ✅ Complete — see `HANDOFF.md` (manual Chrome-GUI load + popup activeTab check still recommended for the user) | User approved Phase 0; Q1 resolved (remote supplied) |
| 2 | Organization, Smart Tags, Duplicate Detection | ✅ Complete — see `HANDOFF.md` | Phase 1 accepted; user authorized Phase 2 on 2026-12-29 |
| 2.1 | UX Completion and Library Management | ✅ Complete — see `HANDOFF.md` | User authorized Phase 2.1 on 2026-12-29 (enhancement phase; Phase 3 unchanged) |
| 2.1.1 | Keyboard Shortcut Save-Time Tagging Fix | ✅ Complete — see `HANDOFF.md` | User authorized Phase 2.1.1 on 2026-12-29 (narrow fix; Phase 3 unchanged) |
| 2.2 | Dark Mode and GitHub Project Documentation | ✅ Complete — see `HANDOFF.md` | User authorized Phase 2.2 on 2026-12-29 (based on integrated `main`) |
| 3.1 | Intelligent Content Detection and Library Classification | ✅ Complete — see `HANDOFF.md` (branch renamed to `feature/phase-3.1-content-classification`) |
| 3 | Library Dashboard, Search, and Filtering | ✅ Complete — see `HANDOFF.md` | Phase 2 accepted; Q2 (MiniSearch) approved |
| 3.2 | Universal Thumbnail and Poster Extraction | ✅ Complete — see `HANDOFF.md` |
| 4 | Backup, Export, and Restoration | ✅ Complete — see `HANDOFF.md` | Phase 3 accepted |
| 5 | Testing, Refinement, and Production Readiness | ✅ Complete — see `HANDOFF.md` | Phase 4 accepted; Q10 clarified |
| 6 | GitHub Release v1.0.0 Packaging | ✅ Package prepared locally (not published) — see `HANDOFF.md` | Phase 5 pushed; awaiting release approval |

```mermaid
flowchart LR
  P0["Phase 0<br/>Planning"] --> P1["Phase 1<br/>Foundation + Saving"]
  P1 --> P2["Phase 2<br/>Organization + Tags + Dupes"]
  P2 --> P3["Phase 3<br/>Dashboard + Search"]
  P3 --> P4["Phase 4<br/>Backup + Restore"]
  P4 --> P5["Phase 5<br/>Production Readiness"]
```

**Phase discipline (Global §8/§9) is absolute:** one phase at a time, its
prompt + Global Instructions read in full first, scope limited to that phase,
tests + production build green, `git diff` reviewed, docs + `HANDOFF.md`
updated, meaningful commit on the phase branch, push per §2, completion
report, then **STOP**. No phase starts on the previous phase's momentum.

## 2. Git and GitHub workflow (Global §10) — current state

Environment inspection (2026-12-28): **not a git repository**, no remotes,
Git 2.56.1 and `gh` 2.108.0 available, no GitHub URL yet supplied.

- **Repository setup (completed at Phase 1 start, 2026-12-28):** user supplied
  `https://github.com/ejenprajapati/personal-video-library` (private; remote
  `main` held only an initial `.gitattributes` commit). Local repo adopted
  that `main`, `.gitignore` added with the private prompt pack as its first
  rule, and the Phase 0 documents were committed locally on `main` as
  `c4b5925 chore: add phase 0 planning documents` (not pushed directly to
  `main`; the commit travels on the Phase 1 feature branch). Work proceeds
  on `feature/phase-1-foundation`. A nested `personal-video-library/` clone
  and a `*.zip` archive sitting in the working folder are git-ignored and
  untouched.
- **Branches:** `main` stays the stable integration branch and is never
  worked on directly. One feature branch per phase:
  `feature/phase-1-foundation`, `feature/phase-2-organization`,
  `feature/phase-3-dashboard`, `feature/phase-4-backup`,
  `feature/phase-5-production`. Merging to `main` only after user review.
- **Per-phase completion:** Conventional-Commit message (e.g.
  `feat: implement video saving`), staged files checked for secrets,
  `.env`, `dist/`, and prompt-pack files, push of the feature branch
  verified, commit hash + push result recorded in `HANDOFF.md` (created in
  Phase 1). Push failures are reported verbatim — never force-pushed around.
- **Known prompt conflict `[APPROVAL Q10]`:** the Phase 5 prompt says "do not
  push unless explicitly instructed", while Global §10.5 authorises automatic
  per-phase pushes once repo setup is approved. Plan: Global §10 governs
  Phases 1–5 unless the user revokes it; confirm once more at the Phase 5 gate.

Standard verification commands established in Phase 1 and used at every gate:
`npm run typecheck`, `npm test`, `npm run build` (+ `npm run lint`).

---

## Phase 0 — Planning and Architecture ✅ (approval pending)

- **Objective:** complete technical specification before any code.
- **Delivered:** `SPEC.md`, `DEVELOPMENT_PLAN.md` (this file),
  `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`; environment + prompt-pack
  inspection (Node v22.13.0 / npm 11.0.0, no pnpm/yarn/bun, not a git repo).
- **Acceptance:** every Prompt 0 deliverable exists in the project root
  (prompt files untouched); documents cross-checked for consistent names,
  enums, fields, phases, and open-question IDs; risks/Q1–Q10 recorded.
- **Next:** user review → approval (with Q1 remote URL) → Phase 1 may start.

---

## Phase 1 — Foundation and Link Saving

- **Objective:** a loadable MV3 extension that reliably saves the current page
  (popup, shortcut, context menu, basic manual entry) into Dexie/IndexedDB,
  with graceful metadata extraction and basic duplicate protection.
- **Features:** Vite + React + TypeScript (strict) scaffold; CRXJS MV3 build
  `[Q7]`; Tailwind + minimal shadcn/ui primitives; Dexie schema v1 (all
  tables/fields per `DATABASE_SCHEMA.md`, services for items + preferences
  first); background worker (menus, commands, save orchestration);
  on-action content extractor with generic priority chain + basic YouTube
  provider cleanup `[Q3]`; generic URL normalisation v1 (ARCH §8 steps 1–7,
  provider canonicalisation deferred to Phase 2); basic popup (current page,
  save states, recent items, open dashboard, duplicate state); dashboard
  shell (sidebar, All Saved, source groups, item list, empty/loading states,
  delete) on `useLiveQuery`.
- **Dependencies:** Phase 0 approval; Q1 repo setup committed first so the
  scaffold lands on `feature/phase-1-foundation` with the prompt pack ignored.
- **Files expected:** `package.json`, `package-lock.json`, `tsconfig*.json`,
  `vite.config.ts`, `vitest.config.ts`, `manifest.config.ts`,
  `public/icons/*`, `src/background/service-worker.ts`,
  `src/content/extractor.ts`, `src/popup/*`, `src/dashboard/*` (shell),
  `src/db/database.ts`, `src/db/services/{items,preferences}.ts`,
  `src/services/{sources,metadata,url,duplicates}/*` (v1 scope),
  `src/types/*`, `src/utils/*`, `src/components/ui/*` (primitives used),
  `src/hooks/*` (first liveQuery hooks + `useSaveRequest` caller-timeout hook),
  first `__tests__`/colocated tests,
  `.gitignore`, `HANDOFF.md` (created), plan/status updates.
- **Technical approach:** ARCHITECTURE §4–§6 as written — worker-mediated
  active-tab saves with `requestId` correlation and tab-title fallback;
  context-menu **link** saves and dashboard **manual** saves follow the
  permission-independent pipelines in ARCH §6.4 (valid URL always savable,
  extraction only where host access exists); popup saves use a caller-side
  response timeout with unknown-outcome/retry semantics per ARCH §6.5;
  extractor is a Dexie-free standalone bundle; popup/dashboard/worker share
  db services; `crypto.randomUUID()` IDs; epoch-ms timestamps.
- **Acceptance criteria:** extension loads unpacked in Chrome (developer
  mode, `dist/`); saving from popup/shortcut/context menu creates a persisted
  record visible in the dashboard; data survives browser restart; extraction
  failure still saves (title/URL/hostname fallback); **a pasted manual URL
  saves with no extraction permission, fetch, or navigation; a context-menu
  link save persists the validated `linkUrl` target (not the containing tab),
  with fallback metadata when the target is not loaded, and invalid/
  unsupported-scheme targets write no record**; repeated save of the same
  URL returns duplicate and creates no second row; **a simulated lost worker
  response leaves the popup in unknown-outcome (never success), and retry/
  check-library resolves to the single existing record**; items display and
  delete (join rows cleaned); `activeTab` grants verified live for all three
  invoke paths (evidence recorded, ARCH §5) — if any path lacks the grant,
  stop and report before deciding on permission changes.
- **Unit tests:** URL normalisation v1 cases (generic tracking params,
  trailing slash, fragment rules, query ordering, preserved meaningful
  params — including **`si` preserved on non-YouTube URLs**); generic
  extractor over HTML fixtures (JSON-LD vs OG vs title priority, sparse
  page); `isSafeHttpUrl` accept/reject table (incl. `javascript:`/`data:`/
  `chrome:`); source derivation (YouTube variants + generic host); save-
  request timeout/unknown-outcome state machine with fake timers.
- **Integration tests:** item CRUD + `normalisedUrl` unique behaviour via
  `fake-indexeddb`; duplicate lookup returns existing item; preferences
  get-or-create; popup/dashboard share one DB (service-level); manual-entry
  save with no extractor involved; lost-response-then-retry yields exactly
  one row and a duplicate result.
- **Build verification:** `npm run typecheck` clean, `npm test` green,
  `npm run build` produces loadable `dist/`; manual Chrome load + save/
  restart/delete smoke recorded in `HANDOFF.md`.
- **Known risks:** CRXJS entry-point quirks (documented manual-Vite fallback,
  Q7); `activeTab`/title availability differing per invoke path (gate above);
  MV3 worker suspension mid-handshake or mid-reply (caller timeout →
  unknown-outcome → idempotent retry; success never shown unconfirmed,
  no keep-alive workarounds);
  Tailwind/shadcn version pairing at scaffold time — exact versions pinned in
  `package-lock.json` and recorded in `HANDOFF.md`, docs amended if needed.
- **Completion note (2026-12-28):** delivered as specified. TypeScript pinned
  to the v6 line because typescript-eslint does not yet support TS 7 (upstream
  issue, HANDOFF). Branded Google Chrome ignores `--load-extension`, so the
  unpacked load was verified in Microsoft Edge (Chromium MV3) via CDP —
  dashboard manual save persisted to IndexedDB and a worker link-save
  completed with fallback metadata; popup `activeTab` injection still wants
  one manual pass in Chrome via `chrome://extensions` (developer mode).

## Phase 2 — Organization, Smart Tags, and Duplicate Detection

- **Objective:** sources, collections, tags + local suggestions, robust
  duplicate detection, content types, and series/episodes atop Phase 1
  without regressing it.
- **Features:** complete source registry + grouping (FR-13); collection CRUD
  + item membership with delete-never-deletes-items semantics (FR-14/15);
  tag entity lifecycle incl. rename-collision rejection (FR-16); suggestion
  engine per ARCH §10 (dictionary + intent rules, cap 5, accept/reject,
  `origin` tracking, master on/off preference) (FR-17); provider URL
  canonicalisation registry (YouTube watch/shorts/live/youtu.be) + duplicate
  UX with explicit metadata-refresh preserving user fields (FR-10–12) `[Q8]`;
  content-type classifier per ARCH §6.2, user-overridable (FR-18); series
  CRUD, episode attach/detach with season/episode fields, manual-first
  linking (no title-similarity auto-grouping) (FR-19–22). Minimal functional
  UI for all of the above (dialogs/panels); polish is Phase 3.
- **Dependencies:** Phase 1 accepted; schema v1 already contains all fields —
  no migration expected (any found necessary follows DATABASE_SCHEMA §9).
- **Files expected:** `src/db/services/{collections,tags,series}.ts`,
  `src/services/tags/{suggestTags,rules/topics,rules/stopwords}.ts`,
  `src/services/url/providers.ts` (YouTube canonicaliser),
  `src/services/metadata/{providers/youtube,classify}.ts`,
  `src/services/{collections,series}/` progress/relationship helpers,
  hooks + components (`CollectionDialog`, `TagEditor`, `SeriesPicker`,
  suggestion chips in popup/edit), tests for each service.
- **Technical approach:** join tables with compound PKs (Schema §4.6/4.7);
  tag/collection uniqueness via `normalisedName` unique indexes; suggestions
  pure + deterministic from the versioned dictionary; duplicate identity
  stays `normalisedUrl`, now provider-canonicalised.
- **Acceptance criteria:** sources group automatically incl. mobile/short
  YouTube hosts; collections/tags fully manageable, deletions safe; example
  titles from the Phase 2 prompt yield sensible suggestions, editable and
  removable, none auto-applied; `youtu.be/<id>` after `watch?v=<id>` is a
  duplicate, different `v=` IDs never merge; content type classifies from
  structured signals and can be corrected; a series holds multiple episodes
  with season/episode ordering and survives episode detachment; Phase 1
  flows re-verified.
- **Unit tests:** normalisation provider cases (shorts/live/youtu.be/watch
  equivalence, distinct-ID separation, fragment-route preservation, **YouTube
  `si`/`t` dropped only on YouTube hosts and `si` preserved verbatim on
  unrelated sites**);
  suggestion engine (phrase hits, stopwords, generic stoplist, cap,
  determinism, diacritics/casing); tag/collection normalisation + uniqueness;
  content-type signal precedence incl. domain-alone negative case.
- **Integration tests:** collection/tag/series CRUD + deletion cascades via
  `fake-indexeddb` (items survive collection/tag/series deletion; join rows
  cleaned); attach/move episode between series; duplicate save returns
  existing ID and refresh preserves tags/notes/status.
- **Build verification:** typecheck + full tests + production build; manual
  Chrome pass over save→organise→duplicate→series journey.
- **Known risks:** suggestion quality is heuristic — false suggestions must
  stay harmless (user-gated, capped, inspectable dictionary); provider
  canonicalisation overreach could merge distinct content — mitigated by
  registry-only rules + negative tests; YouTube markup drift (extractor
  degrades to generic chain, documented limitation).
- **Completion note (2026-12-29):** delivered as specified, including the
  Dexie **v2 migration** that recomputes `normalisedUrl` with provider
  canonicalisation (earliest item wins on collision; see
  `DATABASE_SCHEMA.md` §9). Two defects were caught by verification and
  fixed with regression tests: the preferences liveQuery querier must be
  read-only (`queryPreferences`), and creating a collection no longer
  auto-selects the empty collection. Edge/CDP pass covered organize,
  suggestions, collection assignment, series attach, and YouTube duplicate
  resolution.

## Phase 2.1 — UX Completion and Library Management ✅

- **Objective:** fix video thumbnails, add section-scoped bulk deletion, and
  make smart-tag acceptance part of the save moment — without schema,
  architecture, or scope changes.
- **A. Thumbnails:** YouTube provider gap-fills `hqdefault.jpg` derived from
  the video ID (page metadata still wins); `saveItem` persists the derived
  URL for manual/link saves; dashboard `ItemThumbnail` renders stored →
  derived → placeholder with `onError` fallback and fixed aspect ratio.
  No migration, no image downloads/storage, no new permissions. Existing
  records display the derived thumbnail immediately without DB writes.
- **B. Bulk deletion:** header **Select** mode in every section (source,
  collection, series, all) with scoped selection state, Select/Deselect
  all, live count, confirm dialog (Cancel = untouched), and a transactional
  `deleteItems` service that cascades join rows and spares collections.
- **C. Save-time tagging:** popup shows pre-selected suggestion chips after
  the item is persisted, with **Add selected tags** / **Skip** and an
  applied confirmation; tagging failure can never lose the save. Manual
  dashboard saves auto-open the Organize panel. Keyboard/context-menu
  saves stay interaction-free; suggestions remain in the Organize panel.
- **Verification:** typecheck/lint clean, 77 tests (thumbnail extraction +
  render fallback, bulk service/component scoping + orphan checks, popup
  tagging select/deselect/skip/no-suggestions, manual-save panel), build
  green, Edge CDP pass (derived thumbnail rendered; bulk cancel preserved
  and confirm deleted; reload empty). Popup invocation still wants the
  manual Chrome GUI pass noted in HANDOFF.

## Phase 2.1.1 — Keyboard Shortcut Save-Time Tagging ✅

- **Root cause:** the `commands.onCommand` handler saved successfully and
  returned silently (dashboard opened only on error); Chrome provides no
  reliable programmatic way to open the action popup, so no tagging UI
  could appear on that path.
- **Fix:** after a confirmed save/duplicate result, the worker opens the
  dashboard tagging page (`?itemId=…&tagging=1`, a `SaveTaggingBanner`
  reusing the shared `TagSuggestionPicker`): pre-selected suggestion chips,
  Add selected tags (origin `suggested`) / Skip / Close, success feedback.
  The item is persisted before the page opens; failures keep the existing
  save-error dashboard behaviour and never open tagging; open failures
  leave the saved item and Organize suggestions intact. Context-menu
  saves are unchanged (interaction-free).
- **Verification:** typecheck/lint clean, 85 tests (new worker-listener
  suite: save-then-open ordering, failed-save error path, duplicate
  reuse/preservation, open-failure resilience, context-menu no-tagging;
  banner select/deselect/add/skip/close), build green. CDP/OS keystroke
  attempts could not deliver Alt+Shift+S to the browser in this
  environment — the GUI shortcut pass remains manual (HANDOFF).
- **Responsive navigation (Task B, same branch):** one shared
  `sidebarContent(collapsed, inDrawer)` render drives the desktop aside
  (≥1024px; expanded 256px, persisted collapsed 72px rail with tooltips,
  auto-compact 1024–1279px when unset) and the mobile drawer (<1024px;
  hamburger header, overlay/outside-click/Escape close, scroll lock,
  always starts closed). Preference is `preferences.sidebarCollapsed`
  (no migration). Verified by matchMedia-mocked component tests (5 new)
  and an Edge CDP pass (256→72px, persistence across reload, drawer
  open/close paths, no overflow at 390px).

## Phase 2.2 — Dark Mode and GitHub Project Documentation ✅

- **Dark theme:** semantic CSS tokens with a `.dark` override palette
  (charcoal background → sidebar → card hierarchy, soft-white text,
  preserved destructive/accent hues); Light/Dark/System selector in the
  dashboard sidebar (and drawer), persisted as
  `preferences.theme` (absent = System), applied pre-paint by
  `bootstrapTheme()` in both entry points and kept live via
  `useApplyTheme` (shared liveQuery preference + OS change subscription).
  Hardcoded status colors tokenized (`success`/`warning`/`destructive`).
- **README.md:** professional root README limited to verified
  implementation (features, supported sites, stack from `package.json`,
  architecture diagram, install/usage/dev commands, privacy, status vs
  roadmap, no license specified yet, screenshot placeholders as a
  docs path plan with no fake images/badges).
- **Verification:** typecheck/lint clean, 102 tests (theme resolution,
  persistence, selector, dashboard application + live system change,
  bootstrap, popup sharing), build green with compiled-CSS token check,
  Edge CDP pass (System followed headless dark scheme; Dark persisted
  across reload; Light restored exact light colors).

## Phase 3 — Library Dashboard, Search, and Filtering

- **Objective:** the complete, fast library-management experience at scale.
- **Features:** polished dashboard layout (sidebar: All Saved, Recently
  Saved, sources, collections, Want/Watching/Completed, Archived `[Q4]`,
  Settings placeholder); item cards + compact list rows with grid/list
  toggle persisted in preferences; global MiniSearch `[Q2]` with weights per
  ARCH §11, debounced input, ranked results, no-result states; composable
  filters (source, type, collection, tags, status/archived, date-saved) that
  AND with search; sorting (recent/oldest/title/recently-updated); full
  metadata edit form (title, description, thumbnail URL, creator, duration,
  type, tags, collections, series/season/episode, status, notes) with
  `updatedAt` semantics; delete confirmations; series view with computed
  progress (SPEC §11) and per-episode status; chunked rendering + lazy
  thumbnails; empty/loading/error states throughout.
- **Dependencies:** Phase 2 accepted; Q2 approved (engine swap later would
  touch only `src/services/search/` by design).
- **Files expected:** `src/dashboard/DashboardApp.tsx` (completed),
  `src/components/*` (Sidebar, ItemCard, ItemRow, FilterBar, EditItemDialog,
  SeriesView, ManualEntryDialog, EmptyState…), `src/services/search/*`
  (snapshot, index, pure filter/sort), `src/hooks/*` (search/filter hooks),
  updated `src/popup/*` (open-item deep link), tests.
- **Technical approach:** ARCH §7/§11 — view state local + context, no router
  lib, no global store; snapshot-assembled denormalised rows feed one
  MiniSearch index; pure `applyFilters`/`applySort` pipeline; render first
  100 rows + chunked load-more. `?itemId=` deep link focuses the item.
- **Acceptance criteria:** search finds items by title/source/tag/collection/
  series/description/creator/URL fragment, case-insensitively; multiple
  filters combine correctly with search and sort; every edit/status/tag/
  collection/series/notes change persists across restart; grid/list choice
  persists; series progress counts match hand-checked fixtures; dashboard
  remains responsive with a seeded 5 000-item dataset (measure, record —
  virtualisation only if measurement demands it); Phase 1–2 flows intact.
- **Unit tests:** search ranking/weights, fuzzy+prefix behaviour, combined
  filter predicates (incl. date ranges, archived orthogonality), all four
  sorts, series-progress computation edge cases (empty series, all-skipped,
  mixed), view-preference persistence.
- **Integration tests:** edit-form save round-trips through services to
  IndexedDB; snapshot assembly joins tags/collections/series names correctly;
  deep-link item focus resolves after load.
- **Build verification:** typecheck + tests + production build; manual
  large-dataset run (seed script in dev/test code only — never shipped data),
  timings recorded in `HANDOFF.md`.
- **Known risks:** snapshot rebuild cost at 5k+ (escalation path documented,
  not pre-built); MiniSearch AND-default surprise on multi-word queries
  (relaxation behaviour decided + tested in-phase); thumbnail latency making
  grid scroll janky (lazy loading + placeholders mitigate).

## Phase 3 — Library Dashboard, Search, and Filtering ✅

- **Dashboard:** complete sidebar views (All Saved, recently/want/watching/completed/archived, sources, collections, series), responsive controls, grid/list preference.
- **Search:** MiniSearch snapshot, debounced case-insensitive partial/fuzzy matching, weighted title/series/tag/collection fields.
- **Filtering/sorting:** source/type/collection/tag/status/archived/date predicates AND-composed with search; recently/oldest/alphabetical/recently-updated sorting.
- **Editing:** dialog for title/description/thumbnail/creator/duration/content type/watch status/notes; direct card watch-status selector.
- **Views:** reusable equal-height grid cards (existing Phase 2.1 refinement) plus compact list view; chunking not added prematurely—5k snapshot/benchmark test documents reasonable behavior.
- **Verification:** 112 tests, typecheck/lint/build green; search/filter/sort unit and 5k-seed snapshot coverage.

## Phase 2.3 — Intelligent Content Detection and Library Classification ✅

- Source and content type are independent; source remains hostname-derived.
- Added deterministic classifier with high/medium/low confidence and
  structured/provider/OG/URL/title precedence.
- YouTube watch/shorts/live/video and playlist patterns are reliable.
- Added conservative public-page GoPlay and KissKH adapters; no private APIs,
  auth scraping, or protected content behavior.
- Unknown and manual-URL pages fall back to `bookmark` (existing `other`
  database value remains backward-compatible; no migration). Reclassification
  is transactional and detaches a series only after explicit UI confirmation.
- Low-confidence saves persist first and show a Confirm/Skip type chooser in
  the existing post-save dashboard banner, alongside smart-tag suggestions.
- Added content-type library counts/views for Videos, Movies, TV Series,
  Anime, Playlists, and Bookmarks; cards/edit/filter/search show bookmark
  rather than generic `other`.

## Phase 4 — Backup, Export, and Restoration

- **Objective:** lossless portability — export everything, restore it
  anywhere, never lose the existing library to a bad file.
- **Features:** versioned JSON export (Schema §8 envelope — six arrays plus
  `preferences` object/null, deterministic ordering); strict validation
  pipeline (structure, versions, types, enums, URL safety, recomputed
  `normalisedUrl`, **duplicate IDs, join-table references, series references,
  and episode-field rules per Schema §8.3 — all rejected before any write**);
  import preview (counts, duplicates, errors) with **Merge** (default,
  skip-duplicates, ID remapping per Schema §8.4) and **Replace** (typed
  confirmation, single transaction with rollback);
  CSV export per Schema §8.5 (RFC-4180, BOM, `; ` multi-values); Settings/
  Backup panel (export JSON/CSV, import JSON, last-export info where
  practical, result reports); post-import `integrityCheck`.
- **Dependencies:** Phase 3 accepted (backup UI lives in the completed
  dashboard).
- **Files expected:** `src/services/backup/{backupService,validate,csv,types}.ts`,
  `src/components/BackupPanel.tsx` (+ dialogs), `src/types/backup.ts`,
  tests + round-trip fixtures.
- **Technical approach:** ARCH §12 + Schema §8 as contracts; hand-rolled
  validator shared by preview and apply (validation = first line of defence,
  the single Dexie transaction = second); all-or-nothing record **and
  relationship** validation; merge identity by recomputed
  `normalisedUrl`/slug/name with explicit remapping maps; replace =
  validate→confirm→one transaction (rollback on any failure).
- **Acceptance criteria:** the Phase 4 prompt's round-trip passes (seed →
  export → clear → import → identical data, relationships intact); merge
  into a non-empty library dedupes by URL and reports counts; replace is
  atomic (simulated mid-import failure leaves old data intact); malformed,
  wrong-format, and newer-version files are rejected with messages and zero
  writes; CSV opens cleanly in a spreadsheet with commas/quotes/newlines/
  Unicode intact; large-backup behaviour measured and recorded;
  **relationship-invalid files (duplicate IDs, dangling join/series refs,
  orphan episode fields, negative season/episode) are rejected with zero
  writes in both Merge and Replace**.
- **Unit tests:** serialisation field coverage (every Schema §4 field),
  validator accept/reject table (incl. `javascript:` URLs, bad enums,
  version edges, six-arrays+preferences structure), **relationship-validation
  matrix (each §8.3 rule 1–6 with a targeted invalid fixture)**, CSV escaping
  vectors, merge-mapping logic.
- **Integration tests:** full round-trip; merge with partial overlap;
  replace rollback on induced failure; invalid-relationship import leaves DB
  byte-identical; duplicate-inside-file handling; preferences semantics
  (merge keeps, replace adopts).
- **Build verification:** typecheck + tests + production build; manual
  export→wipe-profile→import→compare pass in Chrome.
- **Known risks:** very large JSON (whole-file `JSON.parse` — acceptable for
  a personal library; measured, error message if the browser refuses);
  ID-remap bugs in merge (covered by overlap-focused integration tests);
  user confusion merge vs replace (preview + explicit confirmation copy).

## Phase 5 — Testing, Refinement, and Production Readiness

- **Objective:** prove the whole product; add no major features.
- **Features:** full-codebase review pass (duplication, dead code, unsafe
  browser-API use, async/Dexie consistency, permission audit, error-handling
  gaps — fix confirmed issues only, no gratuitous refactors); end-to-end
  journey re-run (save → extract → group → suggest/edit tags → duplicate →
  collect → search → status → export JSON → restore → export CSV, per the
  Phase 5 prompt's 15 steps); MV3/service-worker lifecycle + browser-restart
  reliability; security/privacy review (permissions, CSP, XSS surface,
  import validation, no remote code); UI/UX + accessibility polish (spacing,
  focus, labels, empty/loading/error states, keyboard usability); performance
  pass at 5 000 items (search timing, render, thumbnail loading, large
  import/export); final docs (`README.md` with install/dev/build/test/load-
  unpacked/backup instructions + known limitations; SPEC/PLAN/ARCH/SCHEMA
  brought fully in line with shipped reality).
- **Dependencies:** Phase 4 accepted; Q10 push-authority clarified.
- **Files expected:** any of the above touched by confirmed fixes; new
  `README.md`; `e2e/` Playwright smoke suite (persistent-context Chromium
  extension test) where the harness proves reliable; final `HANDOFF.md`.
- **Technical approach:** Phase 5 prompt's eight sections as the checklist;
  every fix lands with its regression test; anything requiring architecture
  change beyond a confirmed-defect fix stops for user approval (Global §14).
- **Acceptance criteria:** all automated suites green (unit/integration/
  component + e2e where shipped); production build succeeds from a clean
  install (`npm ci`); manual journey + lifecycle + restart checks recorded
  with evidence; no critical/high findings open (mediums listed honestly);
  permissions manifest matches ARCH §5 exactly; docs match behaviour.
- **Unit/integration tests:** regression tests for every fix; migration
  test if any schema change occurred meanwhile (Schema §9 pattern);
  integrity-check suite over a messy seeded DB.
- **Build verification:** `npm ci`, typecheck, lint, full tests, production
  build, load-unpacked smoke in Chrome — results quoted, not paraphrased,
  in the completion report. Unrun verifications are stated as unrun.
- **Known risks:** Playwright extension testing flakiness (report honestly;
  manual evidence is the fallback, not a silent skip); scope creep dressed
  as "polish" (gated by the no-new-features rule); late permission findings
  (any change returns to the user with evidence per ARCH §5).

---

## 3. Cross-phase rules

1. **Docs travel with code.** `SPEC/ARCHITECTURE/DATABASE_SCHEMA` are amended
   in the same commit whenever behaviour, structure, or schema changes;
   `DEVELOPMENT_PLAN` status and `HANDOFF.md` are updated per phase.
2. **No silent stack changes.** Deviations (CRXJS fallback, search-engine
   swap, permission changes) follow Global §14: explain, alternatives,
   trade-offs, approval.
3. **Tests are phase gates, not phase tails.** Each phase funds its tests
   inside its own acceptance criteria above.
4. **Prompt-pack hygiene.** `video_library_agent_prompts/` is read as
   instruction in every session and never staged, committed, or pushed.
5. **Session handoffs** follow Global §12 / `07_RESUME_SESSION.md`: inspect
   repo + docs + git state, trust nothing from memory, finish the authorised
   phase before touching the next.

*End of DEVELOPMENT_PLAN.md — Phase 0 planning baseline. STOP: awaiting user approval before Phase 1.*
