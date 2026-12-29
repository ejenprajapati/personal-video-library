# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-29 (Phase 2.3 completion)_

## Current development phase

**Phase 2.3 — Intelligent Content Detection and Library Classification:
complete, pending user review.** No later development phase was started.

## Implementation summary

- Added a deterministic, dependency-free classifier with
  `high | medium | low` confidence.
- Source is still hostname-derived; content type is independent and now
  supports `video`, `movie`, `tv-series`, `anime`, `playlist`, and
  `bookmark`. Existing database `other` remains backward-compatible and is
  exposed as `bookmark` in UI/filter boundaries — no database migration.
- YouTube watch/shorts/live URLs are videos; YouTube playlist URLs are
  playlists. YouTube duplicate normalization remains unchanged.
- Added GoPlay and KissKH public-page adapters (title/meta/LD/URL hints).
  They contain no private APIs, auth scraping, DRM bypass, or protected
  content access.
- Unknown/manual pages and articles fall back to `bookmark`, never generic
  video. Gmail URLs are bookmark fallback and require no Gmail permissions.
- Low-confidence saves persist first, then the existing post-save dashboard
  banner offers What are you saving? (six choices) + Confirm/Skip in
  combination with smart-tag selection. The item is never lost or duplicated.
- Reclassification is user-facing in the edit dialog. Series items require
  explicit confirmation before detaching when moved out of series-compatible
  types.
- Added Library content-type views/counts: Videos, Movies, TV Series,
  Anime, Playlists, Bookmarks. Type filtering/search normalization also
  maps legacy `other` to bookmark.

## Files changed

- `src/services/metadata/contentClassification.ts` + tests.
- `src/services/metadata/classificationTypes.ts`.
- `src/services/metadata/providers/videoAdapters.ts` + tests.
- `src/services/metadata/extract.ts`, `src/services/metadata/classify.ts`.
- `src/db/services/items.ts` + classification/reclassification tests.
- `src/dashboard/SaveTaggingBanner.tsx`, `EditSavedItemDialog.tsx`,
  `DashboardApp.tsx` for confirmation/UI/count/navigation behavior.
- `src/types/entities.ts`, `src/services/search/librarySearch.ts` for
  bookmark compatibility and filtering.
- Planning docs: `SPEC.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`,
  `DEVELOPMENT_PLAN.md`, this handoff.

## Verification

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npm run lint` | ✅ clean |
| `npm test` | ✅ **27 files, 125 tests passed** |
| `npm run build` | ✅ production build succeeded |
| Manual Chrome | Not performed; manual steps below |

## Known limitations

- GoPlay/KissKH adapters are public-page/fixture-based; real protected or
  dynamically loaded layouts may require browser confirmation/adapter tuning.
- GoPlay/KissKH episode-to-series creation is not fully automatic; where
  sufficient public metadata is available, season/episode hints are
  preserved for the existing series relationship UI, without title guessing.
- Low-confidence popup/save tagging is combined through the extension-owned
  post-save dashboard banner, not a competing modal chain.
- Existing `other` records are mapped at UI/filter boundaries rather than
  migrated automatically.

## Manual Chrome testing

1. Save YouTube watch/Short/Live/playlist URLs and verify the expected type.
2. Save an ordinary article and Gmail URL; verify both show `Bookmark`.
3. Save an uncertain page and verify low-confidence confirmation appears
   after persistence, with Confirm/Skip; verify Skip never deletes/duplicates.
4. Edit a series item to Bookmark/Movie and confirm the series-detach warning.
5. Open Library views and verify counts/search/source filters remain
   independent of content-type filters.

## Git

- Corrected feature branch name: `feature/phase-3.1-content-classification`
  (the implementation branch was previously published as
  `feature/phase-2.3-content-classification`; it was renamed locally and
  mirrored with the requested name, preserving the same commits and tip).
- Implementation commit: `1f35daa`
- Docs commit: `e31920b`
- Push status: requested branch and implementation tip are pushed; the old
  published branch remains available and has not been deleted.

## Next phase

No later phase started. Next step requires explicit approval.
