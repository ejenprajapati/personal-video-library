# HANDOFF — Personal Video Library Browser Extension

_Last updated: 2026-12-28 (Phase 1 completion)_

## Current development phase

**Phase 1 — Foundation and Link Saving: complete, pending user review.**
Phase 2 has **not** started and must not start without explicit authorization.

## Completed functionality

- React 19 + TypeScript (strict) + Vite 8 + Tailwind CSS v4 + shadcn/ui-style
  Button/Input primitives (Radix Slot, cva, lucide icons).
- Chrome **Manifest V3** extension via CRXJS: popup, dashboard (registered as
  the options page, opened in a tab), background **module service worker**,
  `save-current-page` command (Alt+Shift+S).
- Permissions are exactly `activeTab`, `scripting`, `contextMenus` — no
  `host_permissions`, no persistent content scripts, no `tabs`/`storage`.
- **On-action content extractor** (`dist/content/extractor.js`, standalone
  IIFE built by `vite.content.config.ts` after the CRXJS build) implementing
  the priority chain JSON-LD → Open Graph/Twitter → HTML meta → document
  title, with a basic YouTube provider (title-suffix cleanup, channel,
  playlist/shorts/watch hints). Extraction never throws and never blocks saving.
- **Dexie schema v1** with all seven tables from `DATABASE_SCHEMA.md`, plus
  typed db services for items (create/get/list/recent/by-source/update/delete
  with join-row cascade) and preferences (transactional get-or-create).
- Save pipelines per ARCHITECTURE §6.4:
  - Popup/shortcut/page-menu active-tab saves via the worker, with
    request-id-correlated metadata and tab-title/URL fallback.
  - Context-menu **link** saves validate and save the actual `linkUrl`
    target (never the containing tab), attempt extraction only when the
    target is already loaded (reply URL must match), else fallback metadata.
  - Dashboard **manual URL** entry needs no permission/fetch/navigation and
    saves with user/hostname-derived fallback title. Invalid or
    non-http(s) URLs write nothing on every path.
- Caller-side timeout semantics (ARCH §6.5): popup `useSaveRequest` owns an
  8 s timeout; states are saved/duplicate (confirmed only), failed
  (confirmed), and **unknown** with Check-library/Retry; retry resolves
  through duplicate detection — exactly one row, never fake success.
- Basic popup: current page info, Save with all outcome states, recent items,
  open-dashboard/item deep links.
- Dashboard shell: sidebar with All Saved + automatic source groups (counts),
  item cards (thumbnail/source/type/date), open-original, delete with
  confirmation, loading/empty states, manual URL form, `?itemId=` focus and
  `?saveError=` banner handling.

## Verification (actually executed 2026-12-28)

| Command | Result |
|---|---|
| `npm run typecheck` | ✅ clean (strict TS) |
| `npm run lint` | ✅ clean (0 errors, 0 warnings) |
| `npm test` | ✅ **5 files, 30 tests passed** (URL normalisation, source derivation, metadata extraction fixtures, Dexie CRUD/duplicate/preferences via fake-indexeddb, save-request timeout state machine) |
| `npm run build` | ✅ CRXJS build + content IIFE build; `dist/manifest.json` permissions exactly `activeTab/scripting/contextMenus`, popup/dashboard/service-worker/content paths all present |
| Real-browser load (Edge, Chromium-based MV3) | ✅ Headless Edge with `--load-extension=dist` + CDP: extension loaded (own SW target), dashboard opened and **manual save persisted to IndexedDB** (1 item), worker **link-save completed** with fallback title (2 items total). Branded Google Chrome **ignores `--load-extension`**, so load in Chrome via `chrome://extensions` developer mode; popup `activeTab` injection in GUI Chrome remains a recommended one-time manual check |

Build/run commands: `npm ci`, `npm run dev` (HMR), `npm run build` → load
`dist/` unpacked, `npm test`, `npm run typecheck`, `npm run lint`.

## Important implementation decisions (Phase 1)

1. **CRXJS + hybrid content build (Q7 fallback applied narrowly):** CRXJS v3
   bundles manifest-declared entries only; our extractor must not be a
   persistent manifest content script (Q3), so it is built separately as
   `dist/content/extractor.js` and injected via `scripting` on user action.
2. **TypeScript pinned to v6 line:** latest TS 7 breaks typescript-eslint
   (upstream unsupported-version error at scaffold time). Revisit when
   typescript-eslint supports TS 7.
3. **Dashboard = options_ui page (`open_in_tab`)** so CRXJS bundles it as a
   first-class entry; opened via `chrome.runtime.getURL('src/dashboard/index.html')`.
4. **Request-id injection:** worker first injects a tiny `func` that sets
   `globalThis.__pvlRequestId`, then the extractor file, so replies correlate.
5. **Node engine warnings:** some transitive deps (`hashery`, `hookified`)
   declare Node ≥22.18 while this machine has Node v22.13.0. Installs/builds/
   tests all ran successfully; upgrading Node ≥22.18 is recommended for cleanliness.
6. Versions are pinned by `package-lock.json` (React 19.3, Vite 8.4, Dexie
   4.4, Tailwind 4.3, Vitest 5.1, CRXJS 3.0 — see `package.json`).

## Files created / modified (Phase 1)

Created: `package.json`, `package-lock.json`, `tsconfig.json`,
`vite.config.ts`, `vite.content.config.ts`, `vitest.config.ts`,
`manifest.config.ts`, `eslint.config.js`, `public/icons/icon{16,32,48,128}.png`,
`src/index.css`, `src/types/{entities,messages,backup}.ts`,
`src/utils/{id,text,url,cn}.ts`, `src/db/database.ts`,
`src/db/services/{items,preferences}.ts` (+ items tests),
`src/services/sources/deriveSource.ts` (+ tests),
`src/services/url/normalise.ts` (+ tests),
`src/services/metadata/{extract.ts,providers/youtube.ts}` (+ tests),
`src/services/duplicates/find.ts`, `src/content/extractor.ts`,
`src/background/{service-worker.ts,savePipeline.ts}`,
`src/popup/{index.html,main.tsx,PopupApp.tsx}`,
`src/dashboard/{index.html,main.tsx,DashboardApp.tsx}`,
`src/hooks/{useItems,useSaveRequest}.ts` (+ hook tests),
`src/components/ui/{button,input}.tsx`, `src/test/setup.ts`, `HANDOFF.md`.
Modified docs: `DEVELOPMENT_PLAN.md` (status/completion), `ARCHITECTURE.md`
(content-build note). `.gitignore` was added during repo setup (before branch).

## Git

- Branch: `feature/phase-1-foundation`
- Remote: `https://github.com/ejenprajapati/personal-video-library` (private)
- Phase 1 implementation commit: `8c19f93` — `feat: implement extension
  foundation and link saving` (50 files). Prior planning-docs commit
  `c4b5925` on local `main` is carried by this branch (**not** pushed
  directly to `main`).
- Push status: this feature branch (including the follow-up HANDOFF commit
  that records `8c19f93`) is pushed to `origin` immediately after this
  commit; the phase completion report records the verified `ls-remote`
  result. The private prompt pack (`video_library_agent_prompts/`) is
  git-ignored and was never staged.

## Known bugs / unresolved issues

- **Manual Chrome GUI check pending (user):** load `dist/` unpacked in
  `chrome://extensions`, then exercise popup Save on a real video page
  (verifies `activeTab` grant + extractor injection in branded Chrome — Edge
  CDP proved dashboard/worker-link paths, but CDP cannot simulate the popup
  invocation grant). Fallback behaviour is already safe if it fails (URL +
  tab title still save).
- **Dev-mode content bundle:** `npm run dev` (CRXJS HMR) does not rebuild
  `dist/content/extractor.js` automatically; run `npm run build:content`
  after extractor changes during dev. Production `npm run build` always does.
- No Phase 2 features exist yet by design: no collections/tags UI, smart
  suggestions, provider URL canonicalisation beyond Phase 1 generic rules,
  series, search, or backup (schema fields/tables for all of these exist).

## Next recommended steps

1. User reviews this phase (code + `npm run build` load-unpacked smoke in Chrome).
2. On explicit authorization only: Phase 2 per `DEVELOPMENT_PLAN.md`
   (organization services, smart tags, provider canonicalisation incl.
   YouTube `si`/`t`, content types, series) on `feature/phase-2-organization`
   after merging/reviewing this branch per user direction.
