# ARCHITECTURE — Personal Video Library Browser Extension

| Field | Value |
|---|---|
| Status | Phase 0 planning baseline — pending user approval |
| Date | 2026-12-28 |
| Companion docs | `SPEC.md`, `DATABASE_SCHEMA.md`, `DEVELOPMENT_PLAN.md` |

This document defines how the extension is built and how its parts communicate.
Field-level data definitions live in `DATABASE_SCHEMA.md`; product behaviour in
`SPEC.md`. `[APPROVAL]` marks a decision proposed here that needs explicit user
sign-off before the phase that depends on it (consolidated in SPEC §17).

---

## 1. Verified environment baseline (inspected 2026-12-28)

| Item | Finding |
|---|---|
| Working directory | `C:\Users\Nitro\OneDrive\Documents\video_library_agent` — contains **only** `video_library_agent_prompts/`; no existing project, no source files, nothing to overwrite |
| OS | Windows (Microsoft Windows NT 10.0.26300.0) |
| Node.js | **v22.13.0** |
| npm | **11.0.0** (the only package manager present — no pnpm, yarn, or bun) `[APPROVAL Q9: use npm]` |
| Git | 2.56.1.windows.2; directory is **not** a git repository; no remotes `[APPROVAL Q1]` |
| GitHub CLI | `gh` 2.108.0 available |
| Existing conventions | None (greenfield). Conventions below are established by this document and Phase 1 scaffolding. |

Consequence: Phase 1 must pin exact dependency versions at scaffold time
(Node ≥ 20 assumed; verified Node 22 is present), commit `package-lock.json`,
and record the resolved versions back into these docs if they differ from what
is written here. This document deliberately avoids asserting specific latest
version numbers that cannot be verified from the planning environment.

## 2. Technology stack (as mandated by Global Instructions §4)

| Layer | Choice | Notes |
|---|---|---|
| UI | React + TypeScript (strict) + Vite | Two React roots: popup, dashboard |
| Styling | Tailwind CSS + shadcn/ui (copy-in components on Radix primitives) | Only install components as needed; system font stack (no remote fonts) |
| Extension platform | Chrome Extension **Manifest V3** | Background service worker; no persistent background page |
| Build tooling for MV3 | **CRXJS Vite plugin** `[APPROVAL Q7]` | Multi-entry (popup/dashboard/background) with HMR in Chrome. **Phase 1 implementation note:** the on-action content extractor (§6.4) is built as a standalone IIFE (`dist/content/extractor.js`) by `vite.content.config.ts`, run after the CRXJS build, because it must not be declared as a persistent manifest content script. Manual Vite multi-entry remains the documented fallback if CRXJS blocks a future phase |
| Local database | **IndexedDB via Dexie.js** | Shared by popup, dashboard, background worker (same extension origin) |
| Reactive queries | `dexie-react-hooks` (`useLiveQuery`) | No Redux/Zustand in v1 (Decision D6) |
| Search | **MiniSearch** `[APPROVAL Q2]` | In-memory field-weighted index built from a Dexie snapshot; FlexSearch is the fallback if benchmarks fail |
| Testing | Vitest + React Testing Library + `fake-indexeddb`; Playwright (Chromium extension smoke test) where practical | jsdom has no IndexedDB — `fake-indexeddb` is mandatory for Dexie tests |
| Version control | Git + GitHub, npm | Setup pending Q1 (SPEC §17) |

### Decisions log (summary — rationale in the sections noted)

| ID | Decision | § |
|---|---|---|
| D1 | Extraction happens **on user action** via `activeTab` + `scripting` injection; no persistent `<all_urls>` content script, no `host_permissions` in v1 | §5 |
| D2 | **Saving a URL is independent of metadata extraction.** Page/link saves are orchestrated by the background worker; dashboard manual-URL saves call the same save service directly and require no host permission | §4, §6.3–§6.4 |
| D3 | Content script is a **standalone read-only extractor bundle**; it cannot access Dexie/IndexedDB and never modifies host pages | §6.1 |
| D4 | IDs are UUID strings (`crypto.randomUUID()` with fallback); timestamps are epoch-ms numbers internally, ISO-8601 in backup/CSV | §9 |
| D5 | Tag/collection memberships are join tables (`itemTags`, `itemCollections`); episodes are `items` rows with `seriesId` (no separate episode table); source is derived, not a table | Schema doc |
| D6 | State = Dexie `useLiveQuery` + local React state/context for view selection; no routing library and no global store in v1 | §7 |
| D7 | URL normalisation is conservative and provider-aware; original URL always preserved; unique index on the normalised key | §8 |
| D8 | Smart tags are deterministic local rules with a versioned topic dictionary; suggestions are ephemeral until accepted | §10 |
| D9 | Search = MiniSearch over a denormalised in-memory snapshot, combined with pure filter/sort functions over the same snapshot | §11 |
| D10 | Thumbnails stored as URLs only, lazy-loaded, with placeholder fallback | SPEC §8.3 |
| D11 | Backup envelope is versioned (`format` + integer `version`); hand-rolled validator, no new validation dependency | §12 |
| D12 | npm is the package manager (only one present) | §1 |
| D13 | A lost service-worker response is an **unknown outcome**, not a confirmed failure: caller-side timeout, never report success without a confirmed result, idempotent retry protected by the unique `normalisedUrl` index | §6.5 |

## 3. System context

```mermaid
flowchart LR
  subgraph Browser["Chromium browser (MV3)"]
    Page["Any web page<br/>(YouTube, KissKH, …)"]
    CS["Content extractor<br/>(injected on user action)"]
    SW["Background service worker<br/>(menus, shortcuts, save routing)"]
    Popup["Extension popup<br/>(React)"]
    Dash["Dashboard tab<br/>(React, extension page)"]
    DB[("IndexedDB via Dexie<br/>items · collections · tags ·<br/>series · preferences")]
  end
  User["User"] --> Page
  User --> Popup
  User --> Dash
  Popup -- "save request" --> SW
  SW -- "scripting.executeScript (files)" --> CS
  CS -- "ExtractedMetadata message" --> SW
  SW -- "write via db services" --> DB
  Popup -- "read/write via services" --> DB
  Dash -- "liveQuery reads · service writes" --> DB
  Dash -- "export file download / pick backup file" --> User
  Page -. "thumbnail <img> (https URL only)" .-> Dash
```

Key facts this diagram encodes:

- **Popup, dashboard and service worker share one extension origin** and
  therefore one IndexedDB database. They may all use the Dexie services.
- **Content scripts run in the page's isolated world** — they share the DOM
  but *not* the extension's IndexedDB. Extraction and persistence are
  therefore always separated by a message (D3).
- The service worker is **ephemeral** (MV3 terminates it when idle). Nothing
  important may live only in worker memory (NFR-06).
- The only network traffic in v1 is the browser loading thumbnail images the
  user saved. There is no backend, sync, or telemetry.

## 4. Component responsibilities

### 4.1 Background service worker (`src/background/`)

Thin, event-driven, stateless between events. Registered listeners are
installed at top level on every worker start; `onInstalled` handles one-time
setup (context menus, first-run preferences).

| Responsibility | Detail |
|---|---|
| Context menus | Create page/link "Save to Personal Video Library" items on install. Page clicks save the clicked tab's page; **link clicks save `OnClickData.linkUrl` — the actual target link — never the current tab's URL** (§6.4) |
| Keyboard commands | `commands.onCommand` → save active tab pipeline → on confirmed save/duplicate, open the dashboard tagging page for that item (§6.5, Phase 2.1.1); on error, dashboard save-error notice |
| Save orchestration | For popup/shortcut/page-menu saves: inject extractor into the active tab, await the correlated metadata message (best-effort internal timeout → URL/title fallback), then call the shared save service and reply with a discriminated result. For link-menu saves: validate `linkUrl` first, attempt extraction only under the conditions in §6.4, otherwise save fallback metadata derived from the target URL. A valid URL is never rejected merely because extraction is unavailable |
| Message router | `runtime.onMessage` dispatch by `type` (contract in §6.3). The worker makes **no liveness guarantee**: Chrome may terminate it before it replies, so every calling UI applies its own bounded timeout (§6.5) |
| What it must NOT do | Hold authoritative in-memory library state, keep ports open, assume it stays alive, run keep-alive timers/ports, implement business rules locally (rules live in `src/services/`) |

Pending metadata handshakes are keyed by a transient `requestId`, but that
memory dies with the worker. If the worker is killed **after** the database
write commits but **before** its reply reaches the caller, the caller cannot
distinguish that from "never saved" — hence the unknown-outcome state and
idempotent retry defined in §6.5. No partial record results: the write itself
is a single Dexie transaction, and the unique `normalisedUrl` index makes a
retry after a lost response resolve to the existing item instead of a second
row. No keep-alive mechanism is used to paper over MV3 suspension.

### 4.2 Popup (`src/popup/`)

Small React root. Flow: on open, ask the worker for the active tab's extractable
preview (or receive cached-by-the-call metadata), display title/source/thumbnail,
Save button → worker save pipeline under the popup's own response timeout
(§6.5) → render `saved` / `duplicate` (with "Open in library") / confirmed
`error` / `unknown-outcome` (with "Check library" and "Retry save") state;
list recently saved items by a `useLiveQuery` read;
"Open library" opens the dashboard tab (`chrome.runtime.getURL`). The popup
performs **no extraction itself** and writes only through the worker pipeline
for page saves (recent-item deletes, if offered, go through item services).

### 4.3 Dashboard (`src/dashboard/`)

Full-page React root (opened as a browser tab). The main application surface:
sidebar navigation, search/filter/sort, grid/list browsing, item detail/edit,
series view, manual URL entry, and Settings/Backup. It reads through
`useLiveQuery`-backed hooks and writes through services — components never
contain Dexie queries or business rules (Global §5). See §7.

**Manual URL entry is permission-independent by design (§6.4).** Any valid
http/https URL pasted into the dashboard can be saved immediately: saving a
URL never depends on metadata-extraction host access, never prompts for a
permission, and never navigates to or fetches the pasted target. The dashboard
validates the URL, derives source/content-type hints from the URL string
alone, applies the user's title if given (otherwise a hostname/path-derived
fallback title), and calls the save service directly. Metadata extraction is
attempted only where host access already exists (e.g. the user later opens the
page and invokes the popup/refresh flow); incomplete fields stay editable.

### 4.4 Content extractor (`src/content/`)

A standalone bundle injected with `scripting.executeScript({ files: [...] })`
into the active/target tab **only when the user saves**. Responsibilities:
read DOM/structured metadata with the §8.1 priority chain (SPEC), clean
extracted strings (trim, collapse whitespace, strip NULs), validate URLs
(http/https only), and `sendMessage` the result back with the `requestId`.
It imports only `src/types/` and `src/services/metadata/` pure functions —
**never** Dexie, storage, or UI code. It never writes to the page DOM, never
fetches the network, and is a no-op-safe no-throw module: any internal failure
resolves to a partial/empty result so saving still proceeds from URL+title.

### 4.5 Database layer (`src/db/`)

- `database.ts` — the single `PersonalLibraryDatabase extends Dexie` instance,
  schema `version(1)` definition, `open` error handling. Importable from
  popup, dashboard, worker, and tests (`fake-indexeddb` swaps the backend).
- One service module per aggregate (`itemService`, `collectionService`,
  `tagService`, `seriesService`, `preferencesService`) exposing async CRUD +
  intent-level operations (`saveItem(input)`, `deleteItemCascade(id)`,
  `setItemCollections(...)`, …). **All multi-table writes run in a single
  Dexie `rw` transaction** — IndexedDB has no foreign keys, so referential
  integrity is a service-layer contract verified by tests.
- Services depend on `src/types/` and pure utilities only; they never import
  React. Hooks/UI depend on services, never the reverse.

### 4.6 Domain services (`src/services/`)

| Service | Responsibility | Used by |
|---|---|---|
| `sources/` | Hostname → source identity (provider registry: YouTube incl. `youtu.be`/`m.`subdomains, Netflix, …; generic derivation fallback); `deriveSource(url)` | save pipeline, grouping, search snapshot |
| `metadata/` | Pure `extractMetadata(doc, url): ExtractedMetadata` + provider extractors/transforms (SPEC §8 / §6.2 below) | content bundle, tests |
| `url/` | `normaliseUrl(url): string` + provider canonicalisers; `isSafeHttpUrl` | save pipeline, duplicate check, import validation |
| `duplicates/` | `findByNormalisedUrl`, save-result discrimination (`saved` vs `duplicate`) | save pipeline, import merge |
| `tags/` | Normalisation/slug rules, suggestion engine + versioned topic dictionary/stopwords (§10) | save/edit flows |
| `collections/`, `series/`, `items/` | Aggregate operations built on db services (rename rules, deletion semantics, series progress computation) | dashboard/popup hooks |
| `search/` | Snapshot assembly, MiniSearch index lifecycle, query execution, pure filter/sort functions (§11) | dashboard |
| `backup/` | JSON export/import (validate → preview → merge/replace in transaction), CSV serialisation (§12) | dashboard settings |
| `preferences/` | Defaults factory, typed get/update of the singleton record | all surfaces |

### 4.7 Types (`src/types/`)

Single source of truth, imported everywhere: entity interfaces
(`SavedItem`, `Collection`, `Tag`, `Series`, `ItemTag`, `ItemCollection`,
`UserPreferences`), enums (`ContentType`, `WatchStatus`, `ViewMode`,
`TagOrigin`), `ExtractedMetadata`, message contract types, and the backup
envelope type. Schema doc §2 lists every field; changing a field means
changing type + schema + this doc together.

### 4.8 Utilities (`src/utils/`)

Pure, framework-free helpers: `createId()` (UUID with fallback), time
ordering/formatting, text normalisation (shared by tags, slugs, collection
names), CSV escaping, result-type helpers. No I/O in utils.

## 5. Permissions and security posture `[APPROVAL Q3]`

| Permission | Why | Alternative rejected |
|---|---|---|
| `activeTab` | Temporary access to the active tab's URL/title/DOM **when the user invokes** the extension (action click, shortcut, context menu) | `tabs` (sees every tab's URL/title — unjustified) |
| `scripting` | Inject the extractor bundle on user action | Persistent content script on `<all_urls>` (broad host permission shown at install; runs on banking/email pages; unnecessary since extraction only happens on save) |
| `contextMenus` | Page/link save entries | — |
| *(none)* `host_permissions` | With `activeTab`, no broad host access is requested in v1 | `optional_host_permissions: <all_urls>` reserved as a future, separately-approved escape hatch |
| *(none)* `storage` | Preferences live in IndexedDB with everything else (one backup story) | `chrome.storage.local` split-brain |
| *(none)* `history`, `downloads`, `notifications`, `cookies`, `webRequest` | No feature needs them; export uses a normal anchor-download from the dashboard page | — |

The Phase 1 exit checklist includes a live verification that (a) popup-action,
shortcut, and context-menu saves each receive the temporary `activeTab` grant,
and (b) tab title/URL availability behaves as assumed. If evidence shows a
permission must change, development stops at that gate and returns to the user
with the evidence (making the change silently would violate Global §14).

Host access gates **metadata extraction only — never URL saving.** Manual URL
entry (dashboard) and context-menu link saving (§6.4) must work with no
extraction available: neither path requests broader permissions, opens the
target page, or refuses the save. Unavailable extraction degrades to
URL-derived fallback metadata that the user can edit later.

CSP: default MV3 extension-page CSP, tightened only as CRXJS requires.
No remote scripts, no `eval`, system fonts, Tailwind compiled to local CSS.
Dashboard/popup set `<meta name="referrer" content="no-referrer">` so thumbnail
requests do not leak even the (opaque) extension origin beyond what the image
host unavoidably sees. All page/import text renders as React text; URLs are
validated `http:`/`https:` before being used as `href`/`src`.

## 6. Metadata extraction and content classification design

### Universal thumbnail pipeline (Phase 3.2)

The reusable pipeline ranks candidates with provider metadata first, then
JSON-LD image fields, Open Graph (`og:image`, `og:image:url`,
`og:image:secure_url`), Twitter/X image fields, standard image metadata,
and conservative main-content DOM `<img>` fallbacks. Relative URLs are
resolved against the page URL, HTTP/HTTPS-only is enforced, malformed and
unsafe schemes are rejected, tracking-pixel/decorative paths are ignored,
and only valid URL strings are stored. YouTube video IDs retain the existing
`hqdefault.jpg` fallback. Providers (YouTube, GoPlay, KissKH, Netflix,
Vimeo, Twitch) can supply better candidates; generic extraction remains the
fallback for unknown sites. Item rendering uses the stored URL, YouTube
fallback, or source placeholder, and failed `<img>` loads never retry. (Phase 2.3)

Source and content type are independent axes: `deriveSource(url)` returns
where the item came from (YouTube, GoPlay, KissKH, Gmail, hostname, …), while
`classifyContent()` returns what was saved (`video`, `movie`, `tv-series`,
`anime`, `playlist`, `bookmark`).

Deterministic precedence: strong provider and structured metadata → JSON-LD
→ Open Graph → URL patterns (YouTube watch/shorts/live/video, playlist) →
conservative title/page/provider signals → low-confidence bookmark fallback.
No domain alone establishes a type. `other` remains the database compatibility
value and is exposed as `bookmark`; no migration is required.

Provider adapters: `adaptGoPlay(doc, url)` and `adaptKissKH(doc, url)` read
public page title/meta/LD/URL structure only. They return a provider hint,
optional season/episode/release-year/series fields, and never call private or
protected APIs. Gmail URLs are bookmark fallback only; the extension does not
request Gmail access or read private mail.

Every result includes `classificationConfidence: high|medium|low` and
`classificationReasons`. High confidence is automatic. Medium is saved and
may offer a lightweight review. Low confidence is saved first, then a
small dashboard/save-page confirmation asks what was saved (six options);
closing/skipping never removes or duplicates the item. Context-menu saves
remain interaction-free.

## 6. Legacy Metadata extraction design

### 6.1 Module shape

```ts
// src/services/metadata/types.ts
interface ExtractedMetadata {
  title?: string; description?: string; thumbnailUrl?: string;
  creator?: string; durationSeconds?: number;
  contentTypeHint?: ContentType;       // from structured data / provider pattern
  sourceHint?: string;                  // provider key, e.g. 'youtube'
}
```

- `extractGeneric(doc, url)` implements the priority chain (JSON-LD → OG/
  Twitter → meta/title → URL fallback) field-by-field: the first source that
  yields a value wins for that field.
- Provider extractors (`providers/youtube.ts` first; others added by registry
  entry only) receive `(doc, url)` and return a *partial* result plus optional
  title-cleaning transforms (e.g. stripping a trailing " - YouTube"). Merge
  rule: provider output fills gaps and may clean the title; it never overrides
  a JSON-LD value. Providers are pure functions over a `Document` — unit-tested
  with HTML fixtures in jsdom, no network, no private APIs/endpoints, no
  `ytInitialData`-style scraping of undocumented internals.
- JSON-LD parsing is defensive: multiple `<script type="application/ld+json">`
  blocks, arrays, `@graph`, malformed JSON (skip block), ISO-8601 duration
  parsing (`PT1H2M3S` → seconds). Everything is treated as hostile text.

### 6.2 Content-type classification (Phase 2 service, fields exist from Phase 1)

Signals in order: JSON-LD `@type` (`Movie`→`movie`, `TVSeries`→`tv-series`,
`VideoObject`→`video`, `PodcastEpisode`/`WebPage`→neutral) → `og:type`
(`video.movie`, `video.episode`, `website`→neutral) → provider URL patterns
(YouTube `/playlist` or `list=`→`playlist`, `/shorts/`/watch→`video`) →
default (`video` unless the page shows no video-ish signals, then `other`).
Domain name alone never decides (SPEC FR-18). The user can always override.

### 6.3 Message contract (background ↔ content ↔ popup)

```ts
type SaveSource = 'popup' | 'keyboard' | 'context-menu-page' | 'context-menu-link' | 'dashboard-manual';
type WorkerRequest =
  | { type: 'PVL_SAVE_ACTIVE_TAB'; requestId: string; source: SaveSource }
  | { type: 'PVL_SAVE_LINK'; requestId: string; linkUrl: string; tabId?: number }
  | { type: 'PVL_PING' };
type ContentMessage =
  | { type: 'PVL_METADATA'; requestId: string; url: string; metadata: ExtractedMetadata };
type SaveResult =
  | { status: 'saved'; itemId: string }
  | { status: 'duplicate'; itemId: string }
  | { status: 'error'; message: string };
```

For `PVL_SAVE_ACTIVE_TAB` the handler injects the extractor → awaits matching
`PVL_METADATA` (best-effort in-worker wait of 3 s, then tab URL/title/hostname
fallback — see §6.5 for why this timer alone proves nothing to the caller) →
`saveItem` service → replies `SaveResult` carrying the same `requestId`.
Listeners are registered synchronously at module top level on every worker
start. `PVL_SAVE_LINK` carries the validated target URL only; its full flow is
§6.4.2. Pure context-menu/keyboard invocations have **no calling UI** awaiting
a promise — §6.5 defines their outcome/retry semantics separately.

### 6.4 Save pipelines — saving a URL ≠ extracting metadata

**Invariant for every path:** persisting a valid http/https URL never depends
on extraction permission, extraction success, thumbnail availability, or any
network fetch. Extraction only *enriches* an item. Where it is unavailable the
item is saved with fallback metadata (title from user input or
hostname/prettified path segment, source from `deriveSource(url)`,
content type from URL patterns or `other`) and remains fully editable later.
No path requests a broader permission, navigates to, or opens the target page
in order to manufacture extraction access (`PVL_SAVE_LINK.linkUrl` is data,
not a navigation instruction). Invalid input on every path — unparseable,
empty, or non-http(s) scheme (`javascript:`, `data:`, `blob:`, `file:`,
`chrome:`, `about:`, `mailto:`, …) — creates **no record** and returns/shows a
validation error.

#### 6.4.1 Active-tab saves (popup, keyboard shortcut, page context menu)

Inject the extractor into the active/clicked tab → correlated metadata or
fallback → duplicate check on `normaliseUrl(tabUrl)` → `saveItem` → reply.

#### 6.4.2 Context-menu link saves — target URL flow (normative)

1. User right-clicks a link → "Save link to Personal Video Library".
   `contextMenus.onClicked` delivers `info.linkUrl` (the link target),
   `info.pageUrl`, and `info.tab` (the page *containing* the link, with its
   own `tab.url`). **The item to save is `info.linkUrl`.** `info.tab.url` /
   tab title must never be substituted as the saved URL for a link save.
2. Worker validates `info.linkUrl` (string, parseable, http/https per above).
   Invalid or unsupported ⇒ abort, write nothing, surface the confirmed
   failure (§6.5). No fallback to the containing page's URL.
3. Worker computes `normaliseUrl(linkUrl)` and checks for an existing item;
   a hit resolves as `duplicate` with the existing ID (no insert, no
   overwrite of user-edited fields).
4. Extraction is **attempted only if all** of the following hold: a `tabId`
   is available, injection under the invocation's temporary grant succeeds,
   and the extractor replies with `url` exactly equal to `linkUrl` (the
   linked page is already loaded in that tab). Any failure or mismatch —
   the normal case, since the target usually is not loaded — discards
   extraction and continues with fallback metadata. The worker never opens,
   navigates to, or fetches `linkUrl` to obtain access.
5. Fallback metadata: title = prettified last path segment, else hostname
   label (the context menu offers no title input); source/content type from
   URL derivation only (`other` when no URL pattern matches; user-correctable).
6. `saveItem({ originalUrl: linkUrl, ...extractedOrFallback })` runs its
   duplicate check + insert in one Dexie transaction; a unique-index race
   resolves as `duplicate`.
7. Feedback/retry: a menu click has no awaiting caller UI (§6.5). The saved
   item appears in any open dashboard/popup via `liveQuery`; retrying the
   menu click after any doubt is safe because step 3/6 resolve a lost
   original completion as `duplicate`, never a second record.

#### 6.4.3 Manual URL entry (dashboard)

1. User pastes a URL (title optional). Dashboard trims and validates it
   exactly as above; invalid input is an inline form error, nothing written.
2. No extraction is attempted from the dashboard for a pasted URL: no
   injection (no invoked tab/grant exists), no fetch of the target (CORS/host
   access absent by design), no permission prompt, no navigation.
3. Fallback title = user's title if given, else hostname/path-derived label;
   source/content type derived from the URL string only (form choice, when
   offered, overrides the derivation).
4. Duplicate check on the recomputed key, then `saveItem` via db services
   directly (dashboard is an extension page; no worker round-trip). The
   awaited service promise is the confirmation channel (§6.5).
5. Absent fields (thumbnail, description, creator, duration) are simply
   absent and editable later — including via the popup/refresh flow if the
   user subsequently opens the page and invokes the extension (Q3 unchanged).

### 6.5 Timeouts, lost responses, and retry under MV3 (normative)

Chrome may terminate the service worker at any idle moment — including after
a database write commits but before the reply is delivered. An in-worker
timer therefore cannot be the caller's source of truth, and **no keep-alive
mechanism** (long-lived ports, intervals, alarms used as a heartbeat) may be
introduced to fight suspension.

- **Internal waits are best-effort only.** The worker's 3 s metadata wait may
  trigger its fallback path *if the worker is still alive*; it guarantees
  nothing about response delivery.
- **The calling UI owns the timeout.** Popup-initiated saves (implemented as a
  `useSaveRequest` hook) wrap `chrome.runtime.sendMessage` in a caller-side
  `SAVE_RESPONSE_TIMEOUT_MS` (8 000 ms, caller code — never worker code, with
  fake-timer tests). Dashboard manual saves await the direct service promise
  instead and need no message timeout.
- **UI outcome states are exactly:** `pending` → `saved` | `duplicate`
  (both only on a `SaveResult` with `itemId` for the current `requestId`) |
  `failed` (confirmed: worker `error` reply, validation error, or rejected
  direct-service promise) | `unknown` (timeout, no response, port closed, or
  `runtime.lastError` — the request may or may not have completed).
  **Success is never displayed without a confirmed result.**
- **Unknown ≠ failed.** The popup shows "No confirmation received — this may
  already be saved" with two actions: *Check library* (looks the item up by
  recomputed `normalisedUrl`; found ⇒ open it as saved/duplicate, absent ⇒
  retry is safe to offer) and *Retry save* (re-issues the identical save
  intent under a fresh `requestId`). If the original operation had completed,
  the retry's duplicate check returns the existing item — the user sees
  "Already saved", and the unique index guarantees no second record. Late
  replies for stale `requestId`s never change UI state.
- **Worker-initiated saves** (context menu, keyboard) have no caller to time
  out: re-invoking the same menu item/shortcut is the retry, resolved
  idempotently by the same duplicate check. Confirmed validation failures on
  these paths are surfaced by focusing/opening the dashboard with a transient
  save-error notice (Phase 2.1.1 exception: the **keyboard shortcut** is an
  explicit save-and-tag invocation, so after a confirmed save/duplicate the
  worker opens the dashboard tagging page `?itemId=…&tagging=1` — Chrome has
  no reliable programmatic action-popup API, and `chrome.action.openPopup()`
  must not be assumed. Context-menu and popup-path successes still never
  steal focus merely to announce themselves). If opening the tagging page
  fails, the item stays saved and suggestions remain in Organize. The Phase 1
  checklist verifies this surface live in Chrome.

## 7. React application structure

Two independent entry points sharing `components/`, `hooks/`, `services/`,
`db/`, `types/`, `utils/`:

```text
PopupApp ──▶ recent items (liveQuery), save states ──▶ worker pipeline
DashboardApp ─▶ view state (sidebar selection, search text, filters, sort)
              ├─ ItemGrid / ItemList ─▶ ItemCard / ItemRow ─▶ edit dialog/panel
              ├─ SeriesView ─▶ episode list + computed progress
              ├─ ManualEntryDialog
              └─ Settings ▸ BackupPanel (Phase 4)
```

- **Responsive navigation (Phase 2.1.1):** the dashboard sidebar content is
  a single `sidebarContent(collapsed, inDrawer)` render reused by the
  desktop aside (≥1024px; expanded 256px or persisted collapsed 72px icon
  rail with tooltips) and the mobile slide-in drawer (<1024px, hamburger in
  a sticky mobile header, overlay + Escape + scroll-lock, always starts
  closed). Breakpoints: ≥1280 expanded by default, 1024–1279 auto-compact
  when unset, <1024 drawer. The explicit preference is the preferences
  record's `sidebarCollapsed` field (no schema migration).
- **Data flow:** components call hooks (`useItemsSnapshot()`, `useCollections()`,
  …) which wrap `useLiveQuery` over db-service reads. Mutations are async
  service calls from event handlers; `liveQuery` re-renders automatically.
  Non-library UI state (selected view, search text, open dialog, grid/list)
  is local `useState`/`useReducer` + one lightweight context for dashboard
  view selection. No router library: views are state, and the single deep link
  (`?itemId=` from the popup) is read once on mount (D6).
- **Search/filter/sort** run in the search service over an in-memory snapshot
  (§11), not in components.
- **shadcn/ui** components live in `src/components/ui/` (copy-in, owned by the
  project); domain components in `src/components/` (item card, sidebar,
  dialogs, empty states). Add a shadcn component only when a phase needs it.

## 8. URL normalisation and duplicate detection (D7)

`normaliseUrl(input)` returns the **dedupe key**; the original URL is stored
verbatim and used for opening. Steps, in order:

1. Parse with `URL`. Reject non-http(s) at the save/import boundary before this.
2. Lower-case scheme/host (the `URL` parser already does); drop default ports.
3. Treat `http`/`https` as equivalent in the key (original preserved).
4. Strip a leading `www.` from the host **in the key only**; collapse known
   mobile hosts **only via the provider registry** (e.g. `m.youtube.com` →
   `youtube.com`). Unknown subdomains are *not* collapsed — `m.example.com`
   and `example.com` may be different services.
5. Path: remove a trailing slash (except root `/`); do **not** decode
   percent-escapes or lower-case the path (paths may be case-sensitive;
   `%2F` must not become `/`).
6. Query: delete **generic** tracking parameters only — any `utm_*` key plus
   `fbclid`, `gclid`, `dclid`, `gbraid`, `wbraid`, `msclkid`, `igshid` — then
   sort remaining keys alphabetically for a stable key. **Every other
   parameter is preserved verbatim**, including multi-valued keys. `si` is
   deliberately **absent** from this generic list: on unrelated websites it
   can be a meaningful (session/share/resource) parameter, so removing it
   generically could merge distinct URLs. `si` is handled only by the
   YouTube-specific rule in step 8.
7. Fragment: drop pure fragments and timestamp fragments (`#t=30s`-style);
   preserve fragments that look like routes (starting with `/`) because some
   apps encode the content path there.
8. Provider canonicalisation (registry, applied after the generic steps):
   For YouTube hosts only (`youtube.com` and recognised subdomains, `youtu.be`),
   drop the YouTube share/timestamp params `si` and `t` **as part of this
   provider rule** — never generically — then canonicalise `watch?v=`,
   `/shorts/<id>`, `/live/<id>`, `youtu.be/<id>` all to
   `https://youtube.com/watch?v=<id>`. On every other website `si` (and any
   non-generic parameter) is preserved exactly. Trade-off accepted and documented: a
   Short and the same video ID's watch page are the same content for library
   purposes; `list=` playlist context is **not** part of the key for YouTube
   (same video saved from a playlist is the same video), which is exactly why
   this rule is provider-scoped rather than generic. Future providers (Vimeo
   etc.) are added one tested registry entry at a time.

The key is stored as `normalisedUrl` with a Dexie **unique index** — the
database itself is the last line of defence against double-inserts from any
surface (popup race, double shortcut press, import). `saveItem` first looks up
the key, returns `duplicate` with the existing ID if found, and treats a
unique-constraint violation from a racing insert the same way. Items with no
valid URL (not producible via v1 UIs, possible only via future data paths)
store `undefined` and are exempt from the index, as IndexedDB does not index
`undefined` keys.

## 9. Identity, time, and multi-context consistency (D4)

- **IDs:** `crypto.randomUUID()` (available in extension pages and service
  workers) with a `getRandomValues`-based fallback in utils. UUIDs (not
  Dexie auto-increment) because backup IDs must stay stable and collision-free
  across merge/restore onto another profile (SPEC FR-33/34).
- **Time:** `createdAt`/`updatedAt` are epoch-millisecond numbers (Dexie
  range/sort friendly; `Date.now()` at mutation). Backup/CSV serialise to
  ISO-8601 strings at the boundary and parse back on import (Schema §8).
- **Multi-context:** popup, dashboard, and worker open the same IndexedDB;
  Dexie transactions serialise writers. `useLiveQuery` surfaces writes from
  any context to open pages. Schema-version upgrades happen only on app
  update; a stuck `versionchange` from a long-open dashboard is an accepted
  v1 limitation (reload resolves it), noted for Phase 5.

## 10. Smart-tag suggestion engine (D8)

Pure, synchronous, dependency-free (`src/services/tags/suggestTags.ts`):

1. **Normalise input:** Unicode NFKC, lower-case, strip diacritics for matching
   (display strings keep original casing in the title), tokenise on
   non-alphanumerics (keeping `c++`, `c#`, `.net`-style tokens), remove a
   versioned English stopword list and tokens shorter than 3 chars (except
   dictionary phrases).
2. **Phrase dictionary** (`rules/topics.ts`, versioned data): curated
   multi-word/single-word topics mapped to a normalised tag — programming
   languages/frameworks, genres, activities — matched against title first,
   then description. Title hits score 3, description hits 1, creator hits 2.
3. **Intent rules:** word stems (`tutorial`, `how-to`, `review`, `documentary`,
   `lecture`, `course`, `walkthrough`, …) map to intent tags; `how to build`
   style patterns are covered by phrase entries, not title templates.
4. **Weak hints, scored lowest:** content type (`tv-series`→`Series` is
   *excluded* as too generic — see stoplist) and source name (excluded too:
   the source is already its own axis). Source may contribute only via
   provider rules with an explicit tested rationale.
5. **Filter:** drop generic stoplist (`watch`, `online`, `video`, `full`,
   `series`, source/host names, the item's own title words above a length
   threshold), already-assigned tags, and duplicates; rank by score then
   first-appearance; **cap at 5**.
6. Output is `string[]` of normalised tag names. The UI offers accept/reject
   per suggestion (Phase 2 popup chips + Phase 3 edit view); accepted tags are
   written with `origin:'suggested'`, typed tags with `origin:'manual'`.
   Renaming a tag updates the `tags` row only; every item follows via the join.

Determinism is a tested property: same metadata in → same suggestions out.

## 11. Search service (D9) `[APPROVAL Q2]`

- **Snapshot:** a single `useLiveQuery` assembles denormalised library rows
  (item + tag names + collection names + series title + source name) in one
  read transaction. At v1 scale (thousands of rows) this is deliberately
  simple; if Phase 5 benchmarks at 5k rows show pain, the documented next step
  is incremental index patching, not a rewrite.
- **Index:** MiniSearch with field weights — title ×3, tags ×2, collections ×2,
  series ×2, creator ×2, source ×1.5, description ×1, URL ×0.5 — prefix search
  on, fuzzy ratio 0.2, `combineWith: 'AND'` for multi-word queries by default
  (falling back to OR-relaxation only in the service if a query returns
  nothing — decided and tested in Phase 3, not improvised in components).
- **Pipeline (pure functions, unit-tested):** `search(query, snapshot)` →
  ranked IDs → `applyFilters(ids, filters)` (source/contentType/collection/
  tag/status/archived/date range, all AND) → `applySort` (`createdAt` desc/asc,
  `updatedAt` desc, title via `localeCompare`).
- **Rendering:** the dashboard renders results incrementally (first 100, then
  "load more" / IntersectionObserver chunks) with lazy thumbnail loading.
  Virtualisation libraries are **not** added unless Phase 5 measurement at
  5k items proves them necessary (avoid premature dependency, Global §13).

## 12. Backup service (D11)

- **Envelope** (full field spec in Schema §8):
  `{ format: 'personal-video-library-backup', version: 1, exportedAt, data: { items, collections, tags, series, itemTags, itemCollections, preferences } }`
  where `data` holds **six arrays** (`items`, `collections`, `tags`, `series`,
  `itemTags`, `itemCollections`) and `preferences` as an object or `null` —
  not a seventh array.
- **Export** is a read transaction producing the envelope; download via
  `URL.createObjectURL` + anchor `download` in the dashboard (no
  `downloads` permission). CSV serialisation is a pure function with RFC-4180
  escaping, `; `-joined multi-value fields, ISO dates, and a UTF-8 BOM.
- **Import** is a strict pipeline — parse → structural validation (hand-rolled
  type guards; unknown top-level `version > supported` rejected) → record/ID/
  relationship validation (Schema §8.3: duplicate IDs, join references, series
  references, episode-field rules — all **before** any database write) →
  normalise → **preview** (counts, would-skip duplicates, errors) → user
  chooses Merge or Replace → single Dexie transaction applies (second line of
  defence), or nothing does. Merge identity
  rules are specified in Schema §8.4 (by `normalisedUrl` for items, by slug/
  normalised name for tags/collections, by ID-with-remap for series).
- Validation lives in `src/services/backup/validate.ts` and is shared by the
  preview and the transactional apply, so the preview cannot promise what the
  apply cannot do.

## 13. Project folder structure (established Phase 1)

```text
video_library_agent/                 # project root (git repo when Q1 resolves)
├─ SPEC.md  DEVELOPMENT_PLAN.md  ARCHITECTURE.md  DATABASE_SCHEMA.md  HANDOFF.md (from Phase 1)
├─ video_library_agent_prompts/      # PRIVATE prompt pack — git-ignored, never committed
├─ manifest.config.ts                # CRXJS MV3 manifest (typed)
├─ package.json  package-lock.json  tsconfig*.json  vite.config.ts  vitest.config.ts
├─ public/icons/                     # icon16/32/48/128.png (Phase 1 placeholders)
├─ src/
│  ├─ background/service-worker.ts   # menus, commands, save orchestration, message router
│  ├─ content/extractor.ts           # standalone injected bundle (no Dexie!)
│  ├─ popup/{index.html,main.tsx,PopupApp.tsx}
│  ├─ dashboard/{index.html,main.tsx,DashboardApp.tsx}
│  ├─ components/ui/                 # shadcn/ui copy-in primitives (as needed)
│  ├─ components/                    # ItemCard, Sidebar, dialogs, EmptyState, …
│  ├─ hooks/                         # useLiveQuery wrappers, useDebouncedValue, …
│  ├─ db/database.ts
│  ├─ db/services/{items,collections,tags,series,preferences}.ts
│  ├─ services/{sources,metadata,url,duplicates,tags,search,backup}/
│  ├─ types/{entities,messages,backup}.ts
│  └─ utils/{id,text,time,csv}.ts
├─ e2e/                              # Playwright extension smoke tests (Phase 5)
└─ dist/                             # production build output (git-ignored)
```

Rules: content bundle imports only `types/` + `services/metadata/` (+ `utils/text`);
`db/` and `services/` never import React or `components/`; `components/` never
import Dexie directly (only via hooks/services); `services/` never import UI.

## 14. Testing architecture

| Layer | Tool | What it proves | Notes |
|---|---|---|---|
| Unit | Vitest | URL normalisation, tag suggestion/normalisation, search ranking, filter/sort, CSV escaping, backup validation/serialisation, series progress | Pure functions; no DOM needed except fixtures |
| DB integration | Vitest + `fake-indexeddb` | CRUD services, unique-key behaviour, collection/tag/series deletion semantics, import merge/replace + rollback | Fresh DB per test file |
| Component | React Testing Library + jsdom | Popup states, dashboard filters/views, edit forms, empty states | jsdom lacks IndexedDB → `fake-indexeddb` setup file |
| Metadata fixtures | Vitest + jsdom | Extractor priority chain and provider transforms over saved HTML samples (generic page, YouTube-like page, sparse page) | Fixtures are synthetic/hand-written, no network |
| E2E smoke | Playwright + persistent Chromium context with `--load-extension` | Real MV3 load, popup save, persistence across browser restart | "Where practical" per Global §4 — if the harness proves flaky in Phase 5 it is reported honestly, not silently dropped |
| Build gates | `tsc --noEmit`, `vitest run`, `vite build` (via npm scripts) | Type safety + production bundle every phase | Phase exit requires all green (Global §9) |

## 15. Error-handling patterns

- Services return typed results for expected conditions (`SaveResult`
  discrimination; import preview with error list) and throw only for
  programmer/unexpected errors. UI never shows raw exception text.
- Extraction failures degrade field-by-field to the next fallback (§6.1);
  total extraction failure still saves URL+hostname label.
- `QuotaExceededError` from IndexedDB is caught at the service boundary and
  surfaced as "storage full — export a backup, then free space" (bulk fix UI
  is out of v1 scope; the message must never claim the save succeeded).
- Every catch either recovers, degrades gracefully, or rolls back a
  transaction — silent swallowing is a review defect (Phase 5 checklist).

## 16. Risks and mitigations (architecture-level)

| Risk | Impact | Mitigation in this design |
|---|---|---|
| CRXJS/MV3 entry-point quirks block Phase 1 | Schedule | Fallback: hand-rolled Vite multi-entry build; decision point inside Phase 1, docs updated, no silent stack change |
| `activeTab` grant unavailable on some invocation path | Extraction unavailable on that path (URL saving still succeeds) | Phase 1 live verification per path; fallback = URL/title-only save (still recorded, §6.4); permission change requires user approval — never silently widened |
| Thumbnail hotlink protection / rot | Broken images | Placeholder UI by source; metadata editable; byte-caching deferred (Decision D10) |
| Service worker killed mid-save / reply lost | Caller cannot tell "saved" from "not saved" | Caller-side timeout + `unknown` state (§6.5); success only on confirmed `SaveResult`; retry/check-library resolves via unique `normalisedUrl` — no duplicate row, no partial record, no keep-alive hacks |
| IndexedDB quota (browser-managed, esp. with byte-cached thumbs) | Save failures at large scale | URL-only thumbs keep DB small; quota error UX (§15); JSON export is the escape hatch |
| Search snapshot cost at 5k+ items | Sluggish dashboard | Measure in Phase 5; documented escalation path (incremental index, then virtualisation) — not pre-built |
| Site markup changes break provider extractors | Title/thumb quality drops | Generic chain underneath providers; fixtures per provider; worst case degrades to og:title (still savable) |

*End of ARCHITECTURE.md — Phase 0 planning baseline.*
