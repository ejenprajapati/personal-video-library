# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-29 (Phase 3.2 completion)_

## Current development phase

**Phase 3.2 — Universal Thumbnail and Poster Extraction: complete, pending
review.** No later phase started.

## Implementation summary

- Added a reusable `extractUniversalThumbnail(doc, pageUrl)` pipeline:
  JSON-LD → Open Graph (`og:image`, `og:image:url`, `og:image:secure_url`)
  → Twitter/X image → standard metadata → conservative main-content DOM.
  Provider-specific metadata is merged before generic candidates and
  YouTube URL fallback remains the final provider fallback.
- JSON-LD supports image strings, ImageObjects (`url`/`contentUrl`), arrays,
  thumbnails/posters and nested `@graph`/mainEntity structures.
- Relative URLs resolve against the page URL. HTTP/HTTPS-only validation
  rejects `javascript:`, `data:`, malformed URLs and obvious tracking-pixel
  paths. Valid CDN URLs with query parameters require no file extension.
- YouTube behavior remains unchanged: watch/Short/live/`youtu.be` URLs derive
  `hqdefault.jpg`; OG/JSON-LD metadata is preferred when available.
- GoPlay/KissKH providers now inspect public OG, Twitter and JSON-LD image
  metadata through the provider-adapter module. They do not invent DOM
  selectors or call private APIs; no protected/authentication scraping.
- Generic providers (Netflix, Vimeo, Twitch and unknown sites) get the full
  generic pipeline; no broad host permission or external image service is
  introduced.
- Duplicate refresh preserves the previous valid thumbnail if refreshed
  extraction yields no valid image. `refreshItemMetadata` sanitizes values
  and only replaces a valid stored URL.
- `ItemThumbnail` continues to render stored URL → YouTube fallback →
  source placeholder, with one failure state and no retry loop. Popup
  thumbnails continue to use the same URL/placeholder behavior.

## Provider limitations

- Unit-tested: generic metadata, JSON-LD, OG/Twitter, URL resolution,
  GoPlay/KissKH adapter public metadata fixtures, YouTube fallback.
- Real GoPlay/KissKH poster success still depends on the live page exposing
  usable OG/JSON-LD/public DOM metadata. No provider is claimed verified
  against real sites here unless a browser run is performed.
- Netflix/Vimeo/Twitch rely on generic public metadata/DOM extraction; no
  provider-specific private endpoint or undocumented structure is used.

## Verification

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npm run lint` | ✅ clean |
| `npm test` | ✅ **28 files, 134 tests passed** |
| `npm run build` | ✅ production build succeeded |
| Manual Chrome | Not performed; manual steps below |

## Files changed

- `src/services/metadata/imageExtraction.ts` + tests.
- `src/services/metadata/extract.ts` — universal pipeline integration.
- `src/services/metadata/providers/videoAdapters.ts` — provider thumbnail
  metadata candidate support for GoPlay/KissKH.
- `src/components/ItemThumbnail.tsx` — already URL/failure/placeholder-based;
  retained with universal candidates as the database/persistence source.
- `src/db/services/items.ts` — thumbnail refresh preservation and
  existing update semantics.
- `ARCHITECTURE.md`, `DEVELOPMENT_PLAN.md`, `HANDOFF.md` updated.

## Manual Chrome testing

1. Save YouTube watch/Short/Live/playlist and verify posters/thumbnails.
2. Save public GoPlay/KissKH movie/series/episode pages and inspect real
   poster extraction; record any provider limitation if metadata is absent.
3. Save Netflix/Vimeo/Twitch/public article pages and verify real OG/Twitter
   image or the source placeholder fallback.
4. Refresh a duplicate with a missing thumbnail and verify it improves;
   refresh with a broken image and verify the previous thumbnail stays.
5. Test popup, dashboard cards and dark/light themes for broken-image fallback.

## Git

- Branch: `feature/phase-3.2-universal-thumbnails`
- Implementation commit + docs commit: created before push; see `git log`.

## Next phase

No later phase started. Waiting for explicit approval.
