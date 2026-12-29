# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-29 (Phase 3.3 organize-dialog/tagging completion)_

## Current development phase

**Phase 3.3 — Organize Dialog and Unified Tagging: complete, pending
review.** No later phase started.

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
| `npm test` | ✅ **28 files, 135 tests passed** |
| `npm run build` | ✅ production build succeeded |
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

## Git

- Branch: `feature/phase-3.2-universal-thumbnails`
- Implementation commits: `e50fbf1`, `26c0a3e`
- Push status: verify remote tip after pushing.
