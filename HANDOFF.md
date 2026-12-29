# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-29 (Phase 2 completion)_

## Current development phase

**Phase 2 — Organization, Smart Tags, and Duplicate Detection: complete,
pending user review.** Phase 3 has **not** started and must not start
without explicit authorization. Phase 1 (foundation/link saving) was
completed and pushed previously (see Git below).

## Completed functionality

- **Source organization:** automatic grouping via the source registry
  (YouTube incl. mobile/music/shorts hosts, Netflix, Vimeo, Twitch) with
  generic hostname derivation for everything else (KissKH, GoPlay, …).
  Sources remain derived snapshots on items — no source table.
- **Collections:** create/rename/delete (case-insensitive unique names),
  sidebar listing with counts, per-item multi-membership toggles in the
  dashboard Organize panel, collection views. Deleting a collection
  removes only memberships — items always survive (tested).
- **Tags:** one Tag row per normalised name (rename with collision
  rejection in the service), per-item assignment with `manual`/`suggested`
  origin tracking, add/remove in the Organize panel, counts. Deleting a
  tag removes only join rows (tested). Tag *rename* has no dashboard UI
  yet — it is a Phase 3 tag-management surface.
- **Smart suggestions:** deterministic local engine (`suggestTags` +
  versioned `topics.ts` dictionary + stopwords). Title-weighted phrase
  rules plus frequency-scored free tokens, cap 5, de-duplicated, existing
  tags/source noise/generic words excluded. The prompt's examples work:
  "Complete Python Django REST API Tutorial" → Programming, Python,
  Django, REST API, Tutorial; "How to Build a PC" → Tutorial, Hardware,
  Technology. Suggestions are ephemeral until accepted (popup chips and
  Organize panel, accept/dismiss per suggestion) and respect the
  `smartTagsEnabled` preference. No external AI/services.
- **Duplicate detection (Phase 2):** provider canonicalisation registry —
  YouTube watch/shorts/live/youtu.be for one video ID collapse to a single
  key, dropping YouTube-only `si`/`t`; `si` and all other parameters are
  preserved on unrelated sites; different IDs never merge (tested,
  including negative cases). Popup duplicate state now offers an explicit
  **Refresh info** action: worker re-extracts and updates only
  extraction-sourced fields, preserving notes/tags/collections/status.
- **Content types:** classifier service with precedence JSON-LD `@type` →
  og:type → provider hint → YouTube URL pattern → media-signal default.
  Domain alone never decides. Extractor now also captures raw
  `structuredType`/`ogType` hints. User correction is via Phase 3 editing
  (field exists and persists from Phase 1).
- **Series/episodes:** series CRUD (tv-series/anime), attach/detach items
  with season/episode numbers (validated ≥ 0, cleared together on detach),
  episode ordering (missing numbers last, never title-guessed), computed
  series progress, series sidebar views with progress text, and
  create-series-from-panel flow. Deleting a series detaches episodes —
  items survive standalone (tested). No title-similarity auto-grouping.

## Verification (actually executed 2026-12-29)

| Command | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npm run lint` | ✅ clean |
| `npm test` | ✅ **12 files, 63 tests passed** — collections/tags/series CRUD + cascades, suggestion engine, classifier precedence incl. domain-alone negative case, provider canonicalisation incl. `si` preservation off-YouTube, refresh preservation, DB v1→v2 migration fixture, DashboardApp organize-panel regression render |
| `npm run build` | ✅ CRXJS + content IIFE builds succeed |
| Real-browser (Edge/Chromium MV3 via CDP) | ✅ Manual save → Organize panel showed the exact 5 expected suggestions → manual tag added → collection created + assigned → series created with S1/E2 attach → all persisted after reload (IndexedDB counts verified) → worker `youtu.be` link-save resolved **duplicate** of the earlier watch save (same itemId) |

Two defects were found by this verification and fixed with regression
coverage: (1) the preferences `useLiveQuery` querier used the read-write
get-or-create call, which Dexie forbids in liveQuery — split into a
read-only `queryPreferences` for hooks (get-or-create remains for the
worker's onInstalled); (2) creating a collection auto-selected the empty
collection and hid the item being organized — creation now stays on the
current view.

## Important implementation decisions (Phase 2)

1. **DB schema v2 migration** recomputes `normalisedUrl` with provider
   canonicalisation. Collisions keep the earliest item and remove later
   duplicates + their join rows (DATABASE_SCHEMA §9). Tables/fields unchanged.
2. **Dictionary scoring:** field weights title 3 / creator 2 / description 1;
   the same tag's score accumulates across matched rules (Programming
   legitimately outranks single mentions), free tokens need score ≥ 2.
3. **Refresh is popup-scoped** (the page is loaded there): new optional
   `refresh` flag on `PVL_SAVE_ACTIVE_TAB`; dashboard manual duplicates
   cannot refresh (no page access) by design.
4. Popup suggestion chips reuse the dashboard's engine/services; accepting
   writes origin `suggested`, manual typing writes `manual` (and upgrades).

## Files created / modified (Phase 2)

Created: `src/db/services/{collections,tags,series}.ts` (+ tests),
`src/services/tags/{suggestTags.ts,rules/topics.ts,rules/stopwords.ts}`
(suggestTags tests), `src/services/metadata/classify.ts` (+ tests),
`src/services/series/progress.ts`, `src/db/database.test.ts`,
`src/dashboard/{OrganizePanel.tsx,DashboardApp.test.tsx}`.
Modified: `src/db/database.ts` (v2 + migration), `src/db/services/items.ts`
(`refreshItemMetadata`), `src/db/services/preferences.ts`
(`queryPreferences`), `src/services/url/normalise.ts` (YouTube registry),
`src/services/metadata/{extract.ts,providers/youtube.ts}`,
`src/types/{entities,messages}.ts`, `src/background/{savePipeline,service-worker}.ts`
(refresh flag), `src/popup/PopupApp.tsx` (suggestion chips + Refresh info),
`src/dashboard/DashboardApp.tsx` (collections/series sidebar, views,
organize toggle), `src/hooks/useItems.ts` (organization hooks), plus
existing test files extended. Docs: `DEVELOPMENT_PLAN.md`,
`DATABASE_SCHEMA.md` §9, this `HANDOFF.md`.

## Git

- Branch: `feature/phase-2-organization` (branched from
  `feature/phase-1-foundation`, which remains unmerged to `main` pending
  user review of Phase 1/2).
- Remote: `https://github.com/ejenprajapati/personal-video-library` (private)
- Phase 2 implementation commit: `5337de0` — `feat: add organization,
  smart tags, and duplicate detection` (34 files). Phase 1 commits
  `8c19f93` + `2e8778f`.
- Push status: this branch (including the follow-up HANDOFF commit) is
  pushed to `origin` immediately after this commit; the phase report
  records the verified `ls-remote` result. Remote `main` is not pushed to
  directly. The private prompt pack remains git-ignored/unstaged.

## Known bugs / unresolved issues

- **Popup-path live verification still wants one GUI pass in Chrome**
  (Phase 1 carry-over): popup Save/Refresh/suggestion-chip acceptance
  depend on the `activeTab` invocation grant, which CDP cannot simulate.
  Dashboard/worker paths were verified in Edge; fallbacks keep saves safe.
- **Tag rename has a service + tests but no dashboard UI yet** (Phase 3
  tag management). Series progress *display* exists; per-episode status
  editing UI is Phase 3.
- **Provider extraction is intentionally thin** (YouTube cleanup/hints over
  the generic chain). KissKH/GoPlay-type sites rely on generic OG/meta —
  documented limitation, items remain editable.
- Suggestion quality is heuristic by design — false suggestions are
  harmless (user-gated, capped, dismissible) but the dictionary will want
  tuning against real usage in Phase 3/5.

## Next recommended steps

1. User reviews Phase 2 (load `dist/` unpacked; try Save → Organize →
   accept a suggestion → create collection/series → save a `youtu.be` link
   already saved as watch).
2. On explicit authorization only: Phase 3 (complete dashboard, MiniSearch
   global search, filters/sorting, full metadata editing incl. tag rename
   UI, watch statuses, notes) on `feature/phase-3-dashboard`.
