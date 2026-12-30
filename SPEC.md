# SPEC — Personal Video Library Browser Extension

| Field | Value |
|---|---|
| Status | Phase 0 planning baseline — pending user approval |
| Date | 2026-12-28 |
| Version | 0.1 (planning) |
| Companion docs | `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `DEVELOPMENT_PLAN.md` |

**How to read this document.** `FR-nn` items are functional requirements,
`NFR-nn` non-functional requirements. Every FR is tagged with the delivery
phase that implements it (see `DEVELOPMENT_PLAN.md`). Where the source prompts
conflict or leave a choice open, this spec records a **proposed decision**
and marks it `[APPROVAL]` — it is not treated as settled until the user
approves it. Open items are consolidated in §17.

---

## 1. Product vision

Personal Video Library is a **local-first browser extension and personal media
collection manager**. A user saves videos, movies, TV series, anime episodes
and playlists found on many different websites into one private, searchable
library, then organises, tracks and revisits them.

It is deliberately **not** a traditional bookmark manager (bookmarks store a
link and little else) and **not** a video downloader/streaming tool. It stores
*references* (URLs) plus available public page metadata, never video files or
streams.

## 2. Target user and context

- A **single personal user** who watches/collects content across many sites
  (e.g. YouTube, KissKH, GoPlay, Netflix, arbitrary streaming/tutorial sites).
- Works on desktop Chromium browsers (Chrome primary, Edge compatible)
  `[APPROVAL Q5]`. Firefox/Safari are not in v1 scope.
- No account, no sign-in, no team sharing, no multi-device sync in v1.

## 3. Core principles (binding)

1. **Local-first** — all library data lives in the browser's IndexedDB.
2. **Privacy** — no accounts, analytics, tracking, telemetry, or external
   services; minimum browser permissions (§15).
3. **Offline-friendly** — the library (titles, tags, statuses, notes) is fully
   usable offline; only remote thumbnail *images* need a network to display.
4. **Source-independent** — no feature depends on one website; website support
   is modular (§8).
5. **Fast organisation** — saving and categorising takes minimal effort
   (popup save, suggestions the user accepts).
6. **Extensible** — new sites/features slot into the registry/service design
   in `ARCHITECTURE.md` without rewiring the app.

## 4. Core use cases

| ID | Use case |
|---|---|
| UC-1 | While watching/browsing a video page, save it to the library in one action; later find it without hunting through browser history. |
| UC-2 | Save the same page twice by accident and be told it already exists, with a way to open the existing entry. |
| UC-3 | Group saved episodes of one show into a series and see per-episode and overall watch progress. |
| UC-4 | Keep personal collections ("Romance Anime", "Documentaries") separate from automatic source groupings ("all YouTube"). |
| UC-5 | Remember words from a title weeks later and retrieve the item via search; combine search with filters (source + status + tag). |
| UC-6 | Track a watch queue: Want to Watch → Watching → Completed/Skipped, per item and per episode. |
| UC-7 | Fix wrong/incomplete auto-extracted metadata by hand; add a personal note ("stopped at 12:40"). |
| UC-8 | Back up the whole library to JSON, restore it on a fresh browser/profile, or merge a second backup without duplicates or data loss. |
| UC-9 | Export a spreadsheet-friendly CSV inventory of the library. |
| UC-10 | Paste a URL manually into the dashboard when the popup/context menu is not convenient (e.g. a link received elsewhere). |

## 5. Content model (summary — details in `DATABASE_SCHEMA.md`)

- **SavedItem** — one saved page/video/episode/movie/playlist. The core record.
- **Source** — automatic grouping derived from hostname (YouTube, KissKH, …).
  Not a user-managed entity; never stored as a separate table in v1.
- **Collection** — user-created grouping; an item may belong to many.
- **Tag** — normalised label; many per item; may originate manually or from an
  accepted smart-tag suggestion.
- **Series** — grouping of episode SavedItems (each episode keeps its own URL,
  status and metadata). Series progress is *computed* from episodes (§11).
- **Preferences** — singleton user settings (view mode, defaults).

Sources, collections and series are three **independent axes** of organisation:
one item simultaneously has a source, zero+ collections, zero+ tags, and
optionally one series. See `DATABASE_SCHEMA.md` §3 for the relationship rules.

## 6. Functional requirements

### 6.1 Saving content (Phase 1; duplicate UX completed Phase 2)

- **FR-01** Save the current page from the **extension popup**. (P1)
- **FR-02** Save the current page via a **keyboard shortcut** (Commands API;
  user-remappable in `chrome://extensions/shortcuts`). (P1)
- **FR-03** Save via **context menu** on a page and on a link. A link save
  captures and validates the **actual target URL** (`linkUrl`), saves that
  target — never the containing page/tab URL — and runs duplicate detection
  on it; invalid/unsupported-scheme targets create no record (ARCH §6.4.2). (P1)
- **FR-04** Save by **manual URL entry** in the dashboard. Any valid
  http/https URL can be saved **without metadata-extraction permission**;
  saving a URL never depends on host access (ARCH §6.4.3). (P1 shell/P3 full form)
- **FR-05** On save, capture what is available: title, original URL, source,
  thumbnail URL, description, creator/channel, duration, content type,
  date saved (§8). **Missing metadata, or unavailable extraction permission,
  must never block saving a valid URL** — save with fallback metadata
  (user/hostname-derived title) and allow later editing. (P1)
- **FR-06** The user can edit any captured field afterwards (§12). (P3)

### 6.2 Automatic metadata extraction (Phase 1; provider rules Phase 2)

- **FR-07** Extraction follows the priority chain: structured data
  (JSON-LD) → Open Graph/Twitter meta → standard HTML meta → document title →
  URL-derived fallback. (P1)
- **FR-08** Website-specific behaviour is a modular **provider registry**
  keyed by hostname pattern; generic extraction works for unknown sites. (P1/P2)
- **FR-09** Only public page content is read. No private website APIs,
  undocumented endpoints, stream interception, downloading, or DRM/access
  circumvention. (All phases — hard boundary)

### 6.3 Duplicate detection (basic Phase 1; full Phase 2)

- **FR-10** Re-saving an already-saved URL must **not** create a second record
  and must not silently overwrite user-edited metadata. (P1 basic exact-URL;
  P2 normalised)
- **FR-11** On duplicate, the UI states the item already exists and offers to
  open the existing record; an explicit "refresh metadata from page" action
  may update extraction fields while preserving user data (tags, collections,
  notes, status). `[APPROVAL Q8 — design §10]` (P2)
- **FR-12** Distinct content must never be merged by similarity of domain or
  title alone (§10). (P2)

### 6.4 Source organisation (Phase 1 basic, Phase 2 complete)

- **FR-13** Items are automatically grouped/browser-filterable by source.
  Known hosts map to display names (e.g. `youtube.com`/`m.youtube.com`/
  `youtu.be` → "YouTube"); unknown hosts derive a display name from the
  hostname. Users never create source groups by hand. (P1/P2)

### 6.5 Collections (Phase 2)

- **FR-14** Create, rename, delete collections; assign/unassign items; an item
  may be in multiple collections; view a collection's contents. (P2)
- **FR-15** Deleting a collection **never** deletes items; only membership
  rows are removed. Collection names are unique case-insensitively. (P2)

### 6.6 Tags and smart suggestions (Phase 2)

- **FR-16** Manual tags: add, remove, rename (rename updates the tag once, all
  items follow); tags are normalised (trimmed, whitespace-collapsed,
  lower-cased) and unique by normalised slug. (P2)
- **FR-17** **Smart tag suggestions** are generated locally and deterministically
  from title/description/creator/source/content type (§9). Suggestions are
  capped (proposed max 5), de-duplicated, and **never applied without user
  acceptance**; accepted suggestions are distinguishable from manual tags. (P2)

### 6.7 Content types (Phase 2 classification; editable any time)

- **FR-18** Every item has a content type: `video`, `movie`, `tv-series`,
  `anime`, `playlist`, `bookmark`; editable by the user. The existing
  database value `other` remains backward-compatible and is exposed as
  `bookmark` in UI/filter boundaries; no migration is required. (P2.3)
  Auto-classification follows: strong provider/structured signals → JSON-LD
  → Open Graph → URL patterns → conservative title/provider signals → low-
  confidence bookmark fallback. It never defaults a domain or unknown page
  to video. Low-confidence saves persist first, then offer a post-save
  six-option type confirmation (Confirm/Skip). (P2.3)

### 6.8 Series and episodes (Phase 2)

- **FR-19** Create a series; attach/detach episode items; store series title,
  optional poster/thumbnail, source, content type. (P2)
- **FR-20** Episodes carry optional `seasonNumber`/`episodeNumber` and sort by
  them inside the series. An item belongs to **at most one** series in v1. (P2)
- **FR-21** **No automatic grouping by title similarity.** Automatic linking is
  permitted only from explicit structured/provider signals; manual linking is
  always possible and is the fallback. Standalone videos stay standalone. (P2)
- **FR-22** Deleting a series detaches its episodes (they become standalone);
  it never deletes episode items. (P2)

### 6.9 Watch status (Phase 3 UI; fields from Phase 1)

- **FR-23** Item status: `want-to-watch` (default on save), `watching`,
  `completed`, `skipped`; manually changeable; persisted. (P1 field, P3 UI)
- **FR-24** Episode status is the item's own status. Series status/progress is
  **computed**: e.g. episodes total/done counts; "Completed" only when every
  episode is completed (§11). (P3)
- **FR-25** `isArchived` is an organisation flag **orthogonal** to watch
  status, with an Archived dashboard view. `[APPROVAL Q4]` — the Phase 3
  prompt lists an "Archived" nav item but no archived status; this spec
  resolves that inconsistency as a separate flag, not a fifth status. (P1 field, P3 UI)

### 6.10 Search, filtering, sorting (Phase 3)

- **FR-26** Global search across title, source, description, creator, tags,
  collections, series name, and URL; case-insensitive, partial/fuzzy matching,
  debounced, ranked, with empty/no-result states. Library choice (proposed:
  MiniSearch) is an approval item. `[APPROVAL Q2]` (P3)
- **FR-27** Filters compose (AND) with each other and with search: source,
  content type, collection, tags, watch status (+archived), date-saved range.
  Active filters are visible and clearable. (P3)
- **FR-28** Sorting: recently added, oldest added, alphabetical (A–Z),
  recently updated. (P3)

### 6.11 Dashboard and popup (defined §7; built Phases 1–3)

- **FR-29** Dashboard: sidebar navigation (All Saved, Recently Saved, source
  groups, user collections, Want to Watch, Watching, Completed, Archived,
  Settings/Backup), grid + compact list views with persisted preference,
  item cards/lists, loading and empty states. (P1 shell, P3 complete)
- **FR-30** Item actions from dashboard (and where sensible popup): open
  original URL, edit metadata, delete (with confirmation), change status,
  manage tags/collections/series, edit notes. Unavailable metadata is omitted
  from display, not shown as empty placeholders. (P3)

### 6.12 Notes (Phase 3)

- **FR-31** Free-text personal note per item (where stopped, why saved, etc.),
  stored as plain text, rendered safely (never as HTML). (P3)

### 6.13 Preferences (Phases 1–3)

- **FR-32** Persisted preferences (at minimum: grid/list view, default sort,
  smart-suggestions on/off) survive restarts and are included in JSON backup
  by default. (P1–P3)

### 6.14 Backup, restore, export (Phase 4)

- **FR-33** Versioned **JSON export** of the complete library (items,
  collections, tags, memberships/tag links, series, preferences) with stable
  IDs preserved; **CSV export** per the fixed column list in
  `DATABASE_SCHEMA.md` §8.5. (P4)
- **FR-34** **JSON import** validates the whole file *before* any write —
  structure/version, field types, duplicate IDs, join-table references,
  series references, and episode-field rules (`DATABASE_SCHEMA.md` §8.3) —
  then applies inside one transaction that rolls back completely on failure
  (validation is the first line of defence, the transaction the second).
  Supports **Merge** (default; never overwrites existing items, de-duplicates
  by normalised URL) and **Replace** (explicit confirmation, atomic).
  Import reports imported/skipped/error counts; a failed import leaves the
  existing library untouched. (P4)
- **FR-35** Backups from a *newer* unsupported format version are rejected with
  an explanatory message, never partially applied. (P4)

### 6.15 Error handling (all phases; verified Phase 5)

- **FR-36** Graceful behaviour for: non-scriptable pages (`chrome://`, Web
  Store, PDFs), pages where extraction returns nothing, broken thumbnail URLs,
  malformed/oversized/incompatible backups, and IndexedDB quota exhaustion —
  each with a human-readable message and **no data loss**. A service-worker
  timeout or lost response is an **unknown outcome**, never reported as
  success or confirmed failure; the calling UI offers check-library/retry,
  and idempotent retry (duplicate detection on the target URL) resolves it
  without creating duplicate records (ARCH §6.5). (P1–P5)

## 7. Surface requirements

### 7.1 Popup (minimal Phase 1; duplicate/tag affordances Phase 2)

Shows current-page information (title, source hostname, thumbnail when
available), a Save button, clear saving/saved/duplicate/confirmed-error and
unknown-outcome states (the latter with "Check library"/"Retry save" —
ARCH §6.5), up to ~5 recently saved items, and an "Open library/dashboard"
action. On duplicate it shows "Already saved" + a way to open the existing
item. Popup quick-tag
acceptance arrives with Phase 2 suggestions. The popup must degrade to
"save URL + tab title" when the page cannot be scripted.

### 7.2 Dashboard (shell Phase 1; complete Phase 3)

A full-page extension tab: sidebar navigation (FR-29), global search (FR-26),
filter/sort controls (FR-27/28), grid/list browsing, item detail/edit view
(metadata form, tags, collections, series + episode fields, status, notes),
series view (episodes ordered by season/episode with computed progress), and a
Settings/Backup section (Phase 4). Deep-linking: opening the dashboard with an
`itemId` parameter (used by popup duplicate flow) focuses that item.
Navigation is responsive (Phase 2.1.1): collapsible sidebar on desktop
(persisted preference; icon rail with tooltips when collapsed) and a
hamburger-triggered slide-in drawer below 1024px containing the same
destinations and Add-by-URL form.

### 7.3 Saving workflows

1. **Popup** — user clicks Save → metadata is extracted from the active tab →
   duplicate check → insert or duplicate response → popup state updates.
2. **Keyboard shortcut** — background receives the command → same pipeline on
   the active tab → **after confirmed persistence** (saved or duplicate) the
   worker opens the dashboard tagging page for that item, where suggested
   tags are pre-selected chips with Add selected tags/Skip (Phase 2.1.1;
   Chrome cannot reliably open the action popup programmatically). Confirmed
   failures surface via the dashboard save-error notice instead, and no
   tagging UI opens. If opening the tagging page fails, the saved item and
   its Organize-panel suggestions are unaffected (ARCH §6.5).
3. **Context menu (page)** — same pipeline on the clicked page. **(link)** —
   saves the validated `linkUrl` target itself (never the containing tab's
   URL); duplicate detection uses that target URL. Extraction against the
   target is attempted only if it is already loaded under the invocation's
   host access — the extension never opens/navigates to/fetches the target —
   otherwise the target is saved with URL-derived fallback metadata
   (ARCH §6.4.2). Invalid/unsupported-scheme targets write nothing.
4. **Manual URL entry** — dashboard form (URL required; title optional).
   Saving needs **no extraction permission** and performs no fetch/injection:
   source/content type are derived from the URL string, the title falls back
   to user input or hostname/path, and every field stays editable afterwards
   (ARCH §6.4.3, §8.3 below).

## 8. Metadata extraction workflow

### 8.1 Priority chain (per field, first hit wins)

1. **Structured data** — JSON-LD in the page (`VideoObject`, `Movie`,
   `TVSeries`, `PodcastEpisode`-style objects, `name`/`description`/`thumbnailUrl`/
   `duration`/`author`); YouTube microformat meta where present.
2. **Open Graph / Twitter cards** — `og:title`, `og:description`, `og:image`,
   `og:type`, `twitter:*`.
3. **Standard HTML metadata** — `<meta name=description>`, `<title>`,
   canonical link, largest plausible thumbnail `<link rel=image_src>`/`<og>` fallbacks.
4. **Document title** (`document.title`, cleaned of common site suffixes only
   when a provider rule says so).
5. **URL fallback** — prettified last path segment or hostname when even the
   title is missing; thumbnail/duration/creator stay absent (allowed).

### 8.2 Captured fields and fallbacks

| Field | Sources in priority order | If absent |
|---|---|---|
| Title | JSON-LD name → og:title → `<title>` → URL slug | hostname-based label |
| Thumbnail URL | JSON-LD thumbnailUrl → og:image → image_src | none (UI shows source placeholder) |
| Description | JSON-LD → og:description → meta description | none |
| Creator/channel | JSON-LD author/creator → meta author → provider pattern | none |
| Duration | JSON-LD `duration` (ISO 8601) → provider structured meta | none |
| Content type | JSON-LD `@type` → og:type → provider URL pattern → default rule (§6.7) | `video`/`other` default |
| Source | hostname → provider registry (§6.4) | always derivable from URL |

### 8.3 Hard limits (accepted, documented to the user)

- Pages that block scripting or require interaction before metadata exists may
  yield title-only results. That is acceptable; the user can edit.
- Manual-URL and context-menu link saves are **not** guaranteed any extracted
  metadata: extraction runs only where host access already exists (never by
  fetching/opening the target, never by widening permissions), and the URL is
  saved regardless with fallback metadata (ARCH §6.4). The dashboard extension
  page cannot fetch arbitrary sites' HTML reliably and must not pretend
  otherwise.
- The MV3 service worker may be terminated before its in-worker timer or reply
  executes. Caller timeouts therefore produce an *unknown outcome* state —
  never fake success — resolvable by check-library/idempotent retry
  (ARCH §6.5, FR-36).
- Thumbnails are stored as **URLs only** in v1 `[APPROVAL Q6]` — displayed via
  lazy-loaded `<img>`; a broken/hotlink-protected thumbnail degrades to a
  placeholder. Storing thumbnail bytes is a future enhancement.

## 9. Smart-tagging workflow (Phase 2 design summary)

1. On save/edit, the tag-suggestion service tokenises title + description +
   creator (Unicode-normalised, lower-cased, stop-words removed).
2. It scores: (a) curated topic-phrase dictionary hits (title weighted above
   description), (b) intent/genre keyword rules (tutorial, review,
   documentary, …), (c) content-type/source hints (weakest).
3. Output: ranked, de-duplicated, normalised suggestions, capped at 5, minus
   tags already on the item and minus a generic stoplist (site names, "watch
   online", source name). No suggestion is stored until accepted (FR-17);
   accepted ones record `origin: 'suggested'` vs `'manual'`.
4. Deterministic and fully local: same input → same suggestions. The topic
   dictionary is a versioned data file in the repo, extendable in code review
   (not user-editable in v1; manual tags cover personal vocabulary).

Worked intent (from the Phase 2 prompt, illustrative only):
"Complete Python Django REST API Tutorial" → Python, Django, REST API,
Programming, Tutorial. "How to Build a PC" → Technology, Hardware, Tutorial.
These emerge from dictionary/rules, never from hard-coded title mappings.

## 10. Duplicate-detection workflow

- Identity key = **`normalisedUrl`** (full algorithm: `ARCHITECTURE.md` §8),
  computed at save/import and stored on the item with a **unique index**.
  The `originalUrl` is always preserved verbatim for opening.
- Conservative rules only: lower-cased host, default-port and `www.` handling,
  trailing-slash normalisation, fragment handling, **generic** tracking-
  parameter removal (`utm_*`, `fbclid`, `gclid`, … — `si` is *not* generic and
  is preserved on unrelated sites), query-parameter ordering, and a small
  provider canonicalisation registry (YouTube watch/shorts/live/youtu.be
  video IDs, whose provider rule drops YouTube's `si`/`t` only on YouTube
  hosts). **All other query parameters are preserved** — they may identify
  the content. Two different YouTube `v=` IDs are different items, always.
- Flow: compute key → lookup → absent: insert; present: return the existing
  item (popup: "Already saved — Open"; dashboard: focus item). Optional
  explicit metadata refresh updates extracted fields only (§6.3 FR-11).
  **Force-creating a duplicate is out of scope for v1** `[APPROVAL Q8]`.
- Title/domain similarity is **never** used to merge or block saves.

## 11. Watch-status and series-progress rules

- Item status lifecycle is manual only; saving never auto-completes anything.
- Series progress (computed on read, never stored as truth):
  - `total` = episode count; `completed` = episodes with status `completed`.
  - Displayed series state: `completed` if total > 0 and all episodes
    completed; `watching` if any episode is `watching` (or some completed and
    some not); otherwise `want-to-watch`; `skipped` episodes count as neither
    in-progress nor completed (they lower the achievable percentage — the UI
    shows `completed/total`, which stays truthful).
- Watching a series never requires a series-level status field in v1.

## 12. Editing rules

Users may edit title, description, thumbnail URL, creator, duration, content
type, source display name (via host mapping — see `DATABASE_SCHEMA.md` §4.3
for what is and is not editable) `[see §17 Q-note]`, tags, collections,
series/season/episode, watch status, archived flag, and notes. Every mutation
updates `updatedAt` in the same transaction. Deletions require confirmation.
No edit is ever overwritten by later extraction without explicit user action.

## 13. Non-functional requirements

| ID | Requirement | Verification |
|---|---|---|
| NFR-01 | Correctness: **zero data loss** on save failures, failed imports, or browser restarts; atomic multi-table writes. | Phase 4/5 integrity tests |
| NFR-02 | Performance at scale: library of **5,000 items** remains usable — search/filter/sort results are subjectively immediate, scrolling uses incremental rendering (load-more chunks); thumbnails lazy-load. Exact timings measured in Phase 5, not promised blindly. | Phase 5 perf test with seeded dataset |
| NFR-03 | Offline: all library data/features work with no network (thumbnails excepted). | Phase 5 checklist |
| NFR-04 | Privacy/security per §15; permissions minimal and justified in the manifest. | Phase 5 security review |
| NFR-05 | Accessibility intent: keyboard-operable dashboard controls, visible focus, labelled icon buttons, sufficient contrast (WCAG 2.1 AA targets for text). | Phase 3/5 review |
| NFR-06 | Reliability under MV3: no feature depends on the background service worker staying alive; every save path works from a cold worker. | Phase 5 lifecycle test |
| NFR-07 | Maintainability: strict TypeScript, layered architecture (`ARCHITECTURE.md`), no logic stranded in components, tests for business logic. | Every phase |
| NFR-08 | Portability: JSON backup restores the identical library (round-trip test is a Phase 4 acceptance criterion). | Phase 4 |

## 14. Out of scope

**v1 non-goals:** accounts/auth, cloud sync or any backend, analytics,
browser-history/bookmark import, downloading/streaming/DRM circumvention,
playback-position tracking inside third-party players, playlist expansion
(importing every video in a playlist), automatic series detection from titles,
fuzzy title-based duplicate merging, force-saving duplicates, bulk editing,
Firefox/Safari builds, mobile browsers, thumbnail byte caching, social
sharing, recommendations/feeds, external AI services.

**Future enhancements (post-v1, need separate approval):** optional
`storage.sync` for preferences only; Firefox MV3 port; "possible duplicate"
title-similarity hints (never auto-merge); storing thumbnail bytes offline;
episode auto-detection from provider structured data; bulk operations.

## 15. Security and privacy requirements

- Permissions `[APPROVAL Q3]`: `activeTab`, `scripting`, `contextMenus` only
  (justified per-permission in `ARCHITECTURE.md` §5). **No** `<all_urls>`,
  `tabs`, `history`, `downloads`, or `storage` permission in v1 (preferences
  live in IndexedDB). Host access gates **extraction only**: manual URL entry
  and link saving work without it and never trigger a permission widening
  (ARCH §5/§6.4). If Phase 1 verification proves a permission necessary
  (e.g. tab title access), that change returns for approval with evidence.
- Content scripts are injected **on user action** and are read-only: they
  extract and return metadata; they never modify pages, never touch the
  database, and never render UI into host pages.
- All extracted/imported text is rendered as React text (no `dangerouslySetInnerHTML`);
  only `http:`/`https:` URLs are ever used as links/thumbnails — `javascript:`/
  `data:` URLs from pages or backups are rejected at the boundary.
- JSON import is fully validated before any write (§6.14); backups are data,
  never code. No remote code loading; extension CSP allows no remote scripts.
- No secrets in source control; `.env` files are git-ignored and unneeded in v1.

## 16. Acceptance summary (per phase — full criteria in `DEVELOPMENT_PLAN.md`)

Phase 1: extension loads in Chrome; save→persist→display→delete works across
popup/dashboard/restart; extraction failure (or absent permission) never
blocks saving a valid URL; manual/link saves use the pasted/target URL with
fallback metadata; lost worker responses show unknown-outcome with idempotent
retry; accidental repeat save creates no duplicate. Phase 2: sources/collections/tags/
suggestions/normalised duplicates/content types/series all work; different
videos never merge. Phase 3: search+filters+sort compose; edits/status/views
persist; 5k-item dataset stays usable. Phase 4: JSON round-trip restores an
identical library; merge dedupes; replace is atomic; malformed files are
rejected untouched; CSV opens correctly. Phase 5: full journey re-verified,
security/permissions reviewed, docs and production build final.

## 17. Open questions requiring approval

| ID | Question | Recommendation in this spec | Blocks |
|---|---|---|---|
| Q1 | GitHub remote URL (repo does not exist yet; directory is not a git repo) | User supplies URL before Phase 1 init/push per Global §10.1 | Phase 1 start |
| Q2 | Search library: MiniSearch vs FlexSearch | **MiniSearch** (simpler API, field weights, sufficient at 5k scale; FlexSearch only if Phase 3/5 benchmarks demand it) | Phase 3 |
| Q3 | Host-access model: persistent `<all_urls>` content script vs on-action `activeTab`+`scripting` injection | **On-action injection** (least privilege; extraction only ever happens on save) | Phase 1 |
| Q4 | "Archived" (Phase 3 prompt) = status or flag? | **Separate `isArchived` flag**, orthogonal to watch status | Phase 1 schema |
| Q5 | Browser targets | **Chrome (MV3) primary; Edge expected compatible**; no Firefox/Safari v1 | Phase 1 |
| Q6 | Thumbnails: hotlinked URL-only vs downloaded bytes | **URL-only v1** (simpler, private, storage-light) | Phase 1 |
| Q7 | Extension build tooling: CRXJS Vite plugin vs hand-rolled multi-entry Vite | **CRXJS, version-pinned at scaffold**; documented manual fallback if it misbehaves | Phase 1 |
| Q8 | Duplicate policy: allow force-save anyway? | **No in v1**; explicit metadata-refresh instead | Phase 2 |
| Q9 | Package manager: only npm exists on this machine (Node 22.13.0/npm 11.0.0; no pnpm/yarn/bun) | **npm + committed `package-lock.json`** | Phase 1 |
| Q10 | Phase 5 prompt says "do not push unless instructed" vs Global §10 authorising auto-push after setup | **Global §10 governs** unless user revokes; confirm at the Phase 5 gate | Phase 5 |

A minor note rather than a question: source *display name* is derived from the
hostname/provider registry and is not a free-text editable field in v1 (the
underlying hostname is the truth); items can still be organised via
collections/tags regardless. If the user wants custom source labels, that is a
small Phase 2+ addition to approve explicitly.

*End of SPEC.md — Phase 0 planning baseline.*
