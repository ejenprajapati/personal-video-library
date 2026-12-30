# DATABASE_SCHEMA — Personal Video Library (IndexedDB via Dexie.js)

| Field | Value |
|---|---|
| Status | Phase 0 planning baseline — pending user approval |
| Date | 2026-12-28 |
| Companion docs | `SPEC.md`, `ARCHITECTURE.md`, `DEVELOPMENT_PLAN.md` |

Database name: `personal-video-library`. Engine: IndexedDB through Dexie.js.
**Schema version 1 is designed complete for all five phases** (fields needed by
Phases 2–3 exist from Phase 1; only services/UI are phased). That is a
deliberate choice to minimise migrations: Phase 1 creates every table below.

---

## 1. Tables at a glance

| Dexie table | Entity | Primary key | Purpose |
|---|---|---|---|
| `items` | SavedItem | `id` (UUID string) | One saved page/video/episode/movie/playlist |
| `collections` | Collection | `id` (UUID string) | User-created groupings |
| `tags` | Tag | `id` (UUID string) | Normalised labels, defined once |
| `series` | Series | `id` (UUID string) | A show/franchise grouping of episode items |
| `itemTags` | ItemTag | `[itemId+tagId]` | Many-to-many item↔tag, with assignment origin |
| `itemCollections` | ItemCollection | `[itemId+collectionId]` | Many-to-many item↔collection |
| `preferences` | UserPreferences | `id` = `'preferences'` | Singleton settings record |
| `libraries` | Library | `id` (stable) | Primary classification (genuine library); built-ins seeded, custom = UUID |
| `savedViews` | SavedView | `id` (stable) | Named filter configurations (system + custom) |

Source is **not** a table: it is derived from the hostname at save time and
snapshotted onto the item (§4.3). Episodes are **not** a separate table: an
episode is an `items` row with `seriesId` set (Decision D5, ARCHITECTURE §2).
There are no other tables in v1.

## 2. Type conventions (all tables)

- IDs `string`, UUIDs from `crypto.randomUUID()` (fallback in `utils/id.ts`).
- Timestamps `number` (epoch ms, UTC). Serialised as ISO-8601 only in backup/CSV.
- Optional fields are `string | undefined` etc. — **never `null` in the
  database** (Dexie/IndexedDB indexing of `undefined` = "absent" is what the
  unique `normalisedUrl` exemption in §4.1 relies on). Import converts `null`
  to `undefined` during validation.
- User text is stored trimmed; empty-after-trim optional text becomes `undefined`.
- Enums are string unions, validated at the service boundary (never trusted
  from extraction or import):

```ts
type ContentType  = 'video' | 'movie' | 'tv-series' | 'anime' | 'playlist' | 'bookmark' | 'other';
type WatchStatus  = 'want-to-watch' | 'watching' | 'completed' | 'skipped';
type ViewMode     = 'grid' | 'list';
type SortOrder    = 'created-desc' | 'created-asc' | 'title-asc' | 'updated-desc';
type TagOrigin    = 'manual' | 'suggested';
```

## 3. Relationship model

```mermaid
erDiagram
  SERIES ||--o{ ITEMS : "has episodes (item.seriesId)"
  ITEMS ||--o{ ITEM_TAGS : "linked by"
  TAGS ||--o{ ITEM_TAGS : "linked by"
  ITEMS ||--o{ ITEM_COLLECTIONS : "member of"
  COLLECTIONS ||--o{ ITEM_COLLECTIONS : "contains"
  ITEMS }o--|| SOURCE : "derived from hostname (no table)"
```

| Relationship | Cardinality | Storage | Deletion rule (service-enforced, transactional) |
|---|---|---|---|
| Series → episode items | 1 → 0..n | `items.seriesId` FK field | Delete series ⇒ items keep living standalone; `seriesId`, `seasonNumber`, `episodeNumber` cleared in the same transaction |
| Item ↔ Tag | n ↔ m | `itemTags` join rows | Delete tag ⇒ its join rows removed; items untouched. Delete item ⇒ its join rows removed |
| Item ↔ Collection | n ↔ m | `itemCollections` join rows | Delete collection ⇒ membership rows removed; **items never deleted** (FR-15) |
| Item → Series | n → 0..1 | `items.seriesId` | An item is in at most one series in v1; reassigning means setting a new `seriesId` |
| Item → Source | n → 1 (derived) | `sourceKey` snapshot fields on item | No source rows exist to delete; grouping is a query/filter |

IndexedDB has **no foreign-key enforcement**: if a join row or `seriesId`
points at a missing record, that is a service bug, not a database event.
Every multi-table mutation runs in one Dexie `rw` transaction, and an
`integrityCheck()` service (§7) can scan for orphans/dangling refs — used by
import post-validation (Phase 4) and the Phase 5 test suite.

## 4. Tables in detail

### 4.1 `items` (SavedItem)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | `string` | ✔ | generated | PK. UUID, stable across backup/restore |
| `originalUrl` | `string` | ✔ | — | Verbatim user/page URL. Must pass `isSafeHttpUrl` (http/https only) |
| `normalisedUrl` | `string \| undefined` | — | computed | Dedupe key per ARCHITECTURE §8. **Unique index.** Recomputed on save and on import (never trusted from a backup file) |
| `title` | `string` | ✔ | URL/hostname fallback | Display title; user-editable |
| `description` | `string \| undefined` | — | — | Extracted or user-typed |
| `thumbnailUrl` | `string \| undefined` | — | — | http/https URL only; hotlinked, may break (ARCHITECTURE Decision D10) |
| `creator` | `string \| undefined` | — | — | Channel/author when known |
| `durationSeconds` | `number \| undefined` | — | — | Integer ≥ 0 when known (JSON-LD ISO-8601 converted at extraction) |
| `sourceKey` | `string` | ✔ | derived | Registry key (`youtube`) or normalised hostname (§4.3). Indexed |
| `sourceName` | `string` | ✔ | derived | Display snapshot (`YouTube`, `KissKH`, …) |
| `sourceHostname` | `string` | ✔ | derived | Hostname sans leading `www.`; grouping fallback |
| `contentType` | `ContentType` | ✔ | denormalised | Effective builtin type of the primary library, kept in sync by services (legacy field; `libraryId` is authoritative) |
| `libraryId` | `string` | ✔ (v3) | derived | FK → `libraries.id`; indexed; exactly one primary library per item |
| `watchStatus` | `WatchStatus` | ✔ | `'want-to-watch'` | Indexed; FR-23 |
| `isArchived` | `boolean` | ✔ | `false` | Indexed; orthogonal to status (FR-25) `[APPROVAL Q4]` |
| `notes` | `string \| undefined` | — | — | Plain text, personal |
| `seriesId` | `string \| undefined` | — | — | FK → `series.id`; indexed; must reference an existing series when set |
| `seasonNumber` | `number \| undefined` | — | — | Integer ≥ 0 (0 = specials) when known; **must be absent when `seriesId` is absent** (§6.3, §8.3) |
| `episodeNumber` | `number \| undefined` | — | — | Integer ≥ 0 (0 = specials/OVA) when known; **must be absent when `seriesId` is absent** (§6.3, §8.3) |
| `createdAt` | `number` | ✔ | save time | Epoch ms; indexed (sorting/date filters) |
| `updatedAt` | `number` | ✔ | = `createdAt` | Epoch ms; indexed; bumped by every mutation service |

Dexie schema string:
`'id, &normalisedUrl, sourceKey, contentType, watchStatus, isArchived, seriesId, createdAt, updatedAt'`

Index rationale: `&normalisedUrl` enforces FR-10 at the storage layer;
`sourceKey`/`contentType`/`watchStatus`/`isArchived` back the dashboard
filters and sidebar views; `seriesId` loads a series' episodes;
`createdAt`/`updatedAt` back sorting and the date-saved filter. No compound
indexes in v1: series episode ordering and combined search/filter/sort run
over the in-memory snapshot (ARCHITECTURE §11), so compound indexes would be
write-cost without a reader. `&normalisedUrl` + `undefined` key = multiple
URL-less items allowed (IndexedDB does not index `undefined`), which no v1 UI
can produce anyway.

### 4.2 `collections`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | `string` | ✔ PK | UUID |
| `name` | `string` | ✔ | Display name as typed (trimmed, internal whitespace collapsed) |
| `normalisedName` | `string` | ✔ | Lower-cased `name`. **Unique index** ⇒ case-insensitive name uniqueness (FR-15) |
| `createdAt` | `number` | ✔ | Epoch ms |
| `updatedAt` | `number` | ✔ | Bumped on rename |

Dexie schema string: `'id, &normalisedName, createdAt'`.
No description field in v1 (not in any phase prompt; YAGNI).

### 4.3 Source derivation (no table)

`deriveSource(url)` (`src/services/sources/`) returns `{sourceKey, sourceName,
sourceHostname}`:

1. **Registry match** (ordered, pattern → identity). v1 entries: YouTube
   (`youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`,
   `youtu.be`, `youtube-nocookie.com` → key `youtube`, name `YouTube`);
   Netflix (`netflix.com` → `netflix`); Vimeo (`vimeo.com`); Twitch
   (`twitch.tv`). New entries are code changes with tests — one hostname
   pattern at a time, never a heuristic that guesses brands.
2. **Generic fallback:** `sourceHostname` = hostname lower-cased sans leading
   `www.`; `sourceKey` = same value; `sourceName` = prettified hostname
   (first DNS label, first letter upper-cased, e.g. `KissKH` stays `Kisskh` —
   imperfect, acceptable, and overridable in spirit via collections/tags).
   Other subdomains are **not** collapsed for unknown hosts.

The snapshot on the item is authoritative for grouping/search. If the registry
later learns a nicer name, existing items are **not** retroactively renamed in
v1 (a backfill migration would be a separate, approved change).

### 4.4 `tags`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | `string` | ✔ PK | UUID |
| `name` | `string` | ✔ | Display form (first-seen casing preserved, trimmed/collapsed) |
| `normalisedName` | `string` | ✔ | Lower-cased, whitespace-collapsed, diacritics preserved for identity. **Unique index** |
| `createdAt` | `number` | ✔ | Epoch ms |

Dexie schema string: `'id, &normalisedName, createdAt'`.
Rename = update `name` (+ `normalisedName`); if the new normalised name is
taken by another tag, the rename is **rejected with a message** in v1 —
merging two tags is a future enhancement, not silent behaviour. Tag↔item
origin (`manual`/`suggested`) lives on `itemTags`, not here, because the same
tag can be manual on one item and suggested-accepted on another.

### 4.5 `series`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | `string` | ✔ PK | UUID |
| `title` | `string` | ✔ | Display title; indexed for lookup/search-snapshot joins |
| `thumbnailUrl` | `string \| undefined` | — | Series poster when available (http/https only) |
| `description` | `string \| undefined` | — | Optional |
| `sourceKey` / `sourceName` / `sourceHostname` | `string \| undefined` | — | Display hint set from the creating episode/page; episodes keep their **own** source fields, which remain authoritative |
| `contentType` | `ContentType` | ✔ | Default `'tv-series'`; service restricts to `'tv-series' \| 'anime'` in v1 |
| `createdAt` / `updatedAt` | `number` | ✔ | Epoch ms |

Dexie schema string: `'id, title, sourceKey, createdAt'`.
No stored status/progress: counts are computed from episode `watchStatus`
(SPEC §11). No unique constraint on title — two different series may share a
title (remake/reboot/different source), and forcing uniqueness would create
false merges.

### 4.6 `itemTags`

| Field | Type | Notes |
|---|---|---|
| `itemId` | `string` | FK → `items.id` |
| `tagId` | `string` | FK → `tags.id` |
| `origin` | `TagOrigin` | `'manual'` (typed/selected by user) or `'suggested'` (accepted suggestion) |
| `createdAt` | `number` | Assignment time (epoch ms) |

Dexie schema string: `'[itemId+tagId], itemId, tagId'` — compound PK makes
duplicate assignment impossible at the storage layer; the separate `tagId`
index serves "all items with this tag" and tag counts; the compound prefix
serves "tags of this item".

### 4.7 `itemCollections`

| Field | Type | Notes |
|---|---|---|
| `itemId` | `string` | FK → `items.id` |
| `collectionId` | `string` | FK → `collections.id` |
| `createdAt` | `number` | Membership time (epoch ms) |

Dexie schema string: `'[itemId+collectionId], itemId, collectionId'`.
Same compound-PK rationale as `itemTags`.

### 4.8 `preferences` (singleton)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | `string` | ✔ PK | `'preferences'` | Literal singleton key |
| `viewMode` | `ViewMode` | ✔ | `'grid'` | Dashboard grid/list (FR-29) |
| `defaultSort` | `SortOrder` | ✔ | `'created-desc'` | FR-28 |
| `smartTagsEnabled` | `boolean` | ✔ | `true` | Gates suggestion generation (FR-17) |
| `maxColumns` | `MaxColumns` | — | `4` | Wide-screen max grid columns (2–6) |
| `lastExportedAt` | `number \| undefined` | — | — | Epoch ms of most recent JSON export (Phase 4) |
| `createdAt` / `updatedAt` | `number` | ✔ | creation | Epoch ms |

Dexie schema string: `'id'`. `getPreferences()` is get-or-create inside a
transaction so popup/dashboard/worker can never race two singletons.

### 4.9 Version-1 schema as code

```ts
// src/db/database.ts (Phase 1)
db.version(1).stores({
  items:           'id, &normalisedUrl, sourceKey, contentType, watchStatus, isArchived, seriesId, createdAt, updatedAt',
  collections:     'id, &normalisedName, createdAt',
  tags:            'id, &normalisedName, createdAt',
  series:          'id, title, sourceKey, createdAt',
  itemTags:        '[itemId+tagId], itemId, tagId',
  itemCollections: '[itemId+collectionId], itemId, collectionId',
  preferences:     'id',
});
```

Note: no `++` auto-increment anywhere — every service assigns UUIDs before
`add()` (D4), which is what makes backup/restore/merge ID-stable.

## 5. Example records

```jsonc
// items row
{ "id": "9b1d…", "originalUrl": "https://www.youtube.com/watch?v=abc123&utm_source=share&t=42s",
  "normalisedUrl": "https://youtube.com/watch?v=abc123",
  "title": "Complete Python Django REST API Tutorial", "creator": "Some Channel",
  "durationSeconds": 3720, "sourceKey": "youtube", "sourceName": "YouTube",
  "sourceHostname": "youtube.com", "contentType": "video", "watchStatus": "want-to-watch",
  "isArchived": false, "createdAt": 1767000000000, "updatedAt": 1767000000000 }
// itemTags row:  { "itemId": "9b1d…", "tagId": "t-77…", "origin": "suggested", "createdAt": … }
```

## 6. Constraints and invariants (service-enforced unless marked DB)

1. **[DB]** `items.normalisedUrl` unique when present. **[DB]** join-table
   pairs unique. **[DB]** `collections.normalisedName`, `tags.normalisedName`
   unique.
2. Every `itemTags`/`itemCollections` row references existing item + tag/
   collection; every `items.seriesId` (when set) references an existing
   series. Checked inside the writing transaction **and**, for backups,
   pre-validated against the file's own tables before any write (§8.3).
3. `seasonNumber`/`episodeNumber` **cannot exist when `seriesId` is absent**
   (episode fields without a series are invalid data, not merely ignored):
   the detach operation clears all three together, and the backup validator
   rejects orphan episode fields (§8.3).
4. `updatedAt ≥ createdAt`, bumped on every mutation of that row (and, for
   join-only changes like adding a collection, on the item row too, so
   "recently updated" sorting reflects organisation work).
5. Enum fields only ever hold the §2 union values; URL fields only http/https.
6. Deleting a series never deletes items; deleting a collection never deletes
   items; deleting a tag never deletes items; deleting an item deletes only
   its join rows (series may become empty and remains until user-deleted).

## 7. Integrity check (service utility, not a UI feature in v1)

`integrityCheck(db)` returns a report: join rows with missing item/tag/
collection, items with dangling `seriesId`, items carrying
`seasonNumber`/`episodeNumber` without a `seriesId`, duplicate
`normalisedName`s, items whose stored `normalisedUrl` ≠ recomputed. Used in
tests, after import
(Phase 4 acceptance), and available to Phase 5 verification. It only *reports*
in v1; there is no automatic repair that could silently destroy user data.

## 8. Backup format (v1) — serialisation contract

### 8.1 Envelope

```json
{
  "format": "personal-video-library-backup",
  "version": 1,
  "exportedAt": "2026-12-28T10:15:30.000Z",
  "data": {
    "items": [], "collections": [], "tags": [], "series": [],
    "itemTags": [], "itemCollections": [], "preferences": null
  }
}
```

### 8.2 Serialisation rules

- Timestamps (`createdAt`, `updatedAt`, join `createdAt`, `exportedAt`) are
  ISO-8601 strings in the file, epoch-ms numbers in the DB.
- `undefined` fields are **omitted** (no `null` in exports).
- Item rows serialise exactly the §4.1 fields (including `seriesId`,
  `seasonNumber`, `episodeNumber`, `isArchived`, `notes`, `durationSeconds`).
- Structure: `data` contains exactly **six array-valued keys** — `items`,
  `collections`, `tags`, `series`, `itemTags`, `itemCollections` — plus
  `preferences` as a **single object or `null`** (never an array). The six
  arrays map to six tables; the preferences object maps to the seventh
  (`preferences`) table, so "seven tables" elsewhere must not be read as
  "seven arrays".
- The six arrays are exported in deterministic order (`createdAt` asc, then
  `id`; join rows by their compound key) so two exports of an unchanged
  library diff cleanly.
- `preferences` is the singleton object or `null` when absent; including it is
  the default (FR-32). Merge-import never overwrites current preferences;
  replace-import adopts the backup's (§8.4).

### 8.3 Validation (all checks run before any write; Phase 4)

**Import pipeline (normative order):** 1) parse the backup file; 2) validate
structure and schema/format version; 3) validate IDs, field types, and
relationships (below); 4) **reject invalid data before any database
modification** (read-only preview lookups against the existing DB are allowed
at this stage; writes are not); 5) perform the import inside a single Dexie
`rw` transaction spanning all affected tables; 6) if anything in that
transaction fails, roll back **all** changes. **Pre-import validation is the
first line of defence; the database transaction (with the unique/compound
indexes of §4 as its backstop) is the second.** Neither layer is optional.

- File parses as JSON object; `format` exact-match; `version` integer:
  `> supported` ⇒ reject ("created by a newer version"); `< 1` or non-integer
  ⇒ reject; future stepwise migrations chain `v → v+1 → … → supported`.
- Structure: `data` is an object containing **six arrays** — `items`,
  `collections`, `tags`, `series`, `itemTags`, `itemCollections` — and
  `preferences` as an object or `null`. `preferences` as an array (or any of
  the six keys as a non-array) is a structural error. A non-null
  `preferences` value must be an object whose known fields type-check
  (`id`, when present, must be `'preferences'`).
- Per record: `id` non-empty string ≤ 128 chars; required fields present and
  correctly typed; enum fields in §2 unions; http/https URLs only; integer
  fields in range (`durationSeconds ≥ 0`, season/episode `≥ 0` — see
  relationship rules below); string lengths sane (title ≤ 1 000 chars etc. —
  exact caps fixed in the validator and its tests, generous enough for
  legitimate data). Optional fields may be omitted or `null` in the file;
  both are treated as absent (`undefined`) in the database.
- Unknown **fields** within a record are ignored (forward-compatible within a
  version); unknown **enum values** and wrong types are errors.
- **Relationship validation (against the backup file's own tables, before
  any write — all are whole-import rejections, never silent repairs):**
  1. **Duplicate IDs within each array are rejected** (`items`, `collections`,
     `tags`, `series` by `id`; join arrays by their `(itemId, tagId)` /
     `(itemId, collectionId)` pair). Duplicate `normalisedName` within
     `collections` or within `tags` is likewise rejected (unique-index
     invariant, §6.1).
  2. Every `itemTags` row's `itemId` exists in `items` **and** its `tagId`
     exists in `tags`.
  3. Every `itemCollections` row's `itemId` exists in `items` **and** its
     `collectionId` exists in `collections`.
  4. Every non-null `items.seriesId` exists in `series`.
  5. `seasonNumber`/`episodeNumber`, when present, are integers ≥ 0.
  6. Episode fields require a series: an item with `seasonNumber` or
     `episodeNumber` present but `seriesId` absent/null is **invalid and
     rejected** (§6.3) — fields are never silently dropped or kept orphaned.
- Duplicate content inside the file is distinct from duplicate IDs: items
  whose **recomputed** `normalisedUrl` collide within `items` are reported in
  the preview. Merge imports the first and skips the rest (counted); Replace
  rejects the file before writing (it could never satisfy the unique index).
- Policy: any structural/record/relationship error ⇒ the whole import is
  rejected at the preview stage with a readable error list. Nothing is
  partially applied — simpler and safer than per-record salvage for a
  personal library.
- `items[].normalisedUrl` from the file is **ignored and recomputed** from
  `originalUrl` (the recomputed value feeds the duplicate checks above). The
  backup is untrusted input even when it looks like ours.

### 8.4 Restore semantics

**Replace:** §8.3 validation (structure, IDs, types, relationships — first
line of defence) → type an explicit confirmation → one Dexie transaction
(second line of defence) clears all seven **tables** (the six array-backed
tables plus `preferences`) and inserts the transformed records (IDs preserved
as in the file; joins/reference fields as in the file, after validation) →
any failure rolls the whole transaction back, leaving the old library intact.

**Merge** (default): validate → preview counts → one transaction:

1. Collections/tags matched by `normalisedName`; existing rows reused,
   missing rows inserted (file ID preserved if free, else fresh UUID and the
   old→new mapping is applied to join rows).
2. Series: file ID preserved if free; if that ID is taken by a series with
   the same normalised title, reuse it; otherwise insert with a fresh UUID
   and remap `items.seriesId` accordingly.
3. Items matched by **recomputed `normalisedUrl`** (identity across profiles):
   existing ⇒ item + its incoming joins are **skipped** (current data wins,
   FR-34) and counted; new ⇒ inserted (file ID if free, else fresh UUID with
   join remapping; `seriesId` remapped via step 2 — §8.3 validation guarantees
   it references a series present in the file, so it always resolves).
4. Join rows are remapped through steps 1–3 and de-duplicated against the
   compound PKs. Post-validation every join row resolves by construction; if
   the in-transaction defensive check nevertheless finds an unresolved
   reference, the whole merge aborts and rolls back (never a silent skip
   that drops relationships).
5. Preferences: current settings kept in merge mode.

The import report always states: imported items, skipped duplicates,
collections/tags/series added vs reused, join rows added, and any warnings.
**Round-trip property (Phase 4 acceptance):** export → clear → import(replace)
→ export again yields an identical envelope except `exportedAt`.

### 8.5 CSV export (Phase 4)

One row per item, columns in this exact order:

`id, title, url, source_key, source_name, source_hostname, creator,
duration_seconds, content_type, description, thumbnail_url, tags,
collections, watch_status, is_archived, series_title, season_number,
episode_number, notes, date_saved, date_updated`

Rules: RFC-4180 escaping (quote fields containing `,`, `"`, CR/LF; double the
quotes), CRLF row endings, UTF-8 BOM prefix for spreadsheet compatibility,
multi-value fields (`tags`, `collections`) joined with `'; '`, dates ISO-8601,
empty cell for absent values, `is_archived` as `true`/`false`, rows sorted
`createdAt` desc then title. CSV is a lossy inventory export only — JSON is
the sole restore format (Phase 4 prompt).

## 9. Migrations and versioning strategy

- **Dexie schema version** (`db.version(n)`) and **backup format version**
  (§8.1) are independent counters, mapped in code (`backup v1 ↔ DB schema 1`
  today). A change bumps the backup version only if serialised shape changes;
  a DB-only internal change (e.g. a new index) does not.
- Changes are **additive first**: new optional fields/indexes/tables need only
  a new `version(n).stores(...)` plus an `.upgrade()` backfill where defaults
  are required. Fields are never repurposed; removal/renaming is a major
  change requiring user approval (Global §14) and a backup-format bump.
- Every migration ships with a test: build a fixture DB at version `n−1`
  (seeded via the old schema definition), open at `n`, assert rows survive
  with backfilled values. With v1 designed complete, the first real migration
  may not occur until post-v1 — the *mechanism* and test pattern are Phase 1
  deliverables, exercised with a synthetic bump only if a real need appears.
- **Implemented (Phase 2):** DB schema **v2** keeps the §4.9 tables/fields
  identical and its upgrade recomputes every `items.normalisedUrl` with the
  provider-aware normaliser (YouTube watch/shorts/live/youtu.be equivalence).
  On collision the earliest `createdAt` item wins; later duplicates and their
  join rows are removed in the same migration. Covered by
  `src/db/database.test.ts` (seeded-v1 → v2 fixture).
- **Implemented (Phase 3.4.3):** DB schema **v3** adds `libraries` and
  `savedViews`, seeds stable built-ins (`library-video` … `library-bookmark`,
  hidden `library-uncategorized`) and five system views, and backfills
  `items.libraryId` from legacy `contentType` (`other`/missing → bookmark).
  No item IDs or relationships change. Fresh installs seed lazily via
  `ensureDefaultLibrariesAndViews`. The planned Phase 4 backup envelope
  must be version 2 including `libraries`/`savedViews` (assignments live
  on items as `libraryId`).
- **Implemented (Phase 4):** Backup format **v2** adds `libraries` and
  `savedViews` arrays plus `items[].libraryId`, matching DB schema v3;
  legacy v1 backups remain importable (backfilled with built-in libraries
  and system views during validation). Read-only `integrityCheck()` lives in
  `src/db/services/integrity.ts`.
- **Implemented (Phase 5):** Startup `VersionError` / DB-open failure
  handling renders `DatabaseErrorFallback` in both dashboard and popup
  entry points instead of crashing.
- The service-worker/dashboard `versionchange` hitch (§9, ARCHITECTURE §9) is
  accepted: reloading an open page resolves a blocked upgrade.

## 10. Scale expectations

Design target: 5 000 items, ~50 collections, ~500 tags (NFR-02). IndexedDB
handles this trivially for storage; the hot paths are search (in-memory
MiniSearch snapshot, ARCHITECTURE §11) and dashboard rendering (chunked).
No sharding, pagination-at-DB, or worker-offload complexity is justified in
v1 — Phase 5 measures at 5k rows and the escalation path is documented there
if measurement demands it.

*End of DATABASE_SCHEMA.md — Phase 0 planning baseline.*
