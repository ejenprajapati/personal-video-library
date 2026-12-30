import { defineManifest } from '@crxjs/vite-plugin';

// Manifest V3 — minimum permissions only (ARCHITECTURE §5 / SPEC §15).
// No host_permissions and no manifest content_scripts: the extractor is
// injected on user action via activeTab + scripting (Q3).
// The dashboard is registered as the options page (open_in_tab) so CRXJS
// bundles it as a first-class entry; it is opened via
// chrome.runtime.getURL('src/dashboard/index.html').
export default defineManifest({
  manifest_version: 3,
  name: 'Personal Video Library',
  short_name: 'Video Library',
  version: '1.0.0',
  description:
    'Save, organize, search and manage videos, movies, series, anime and playlists from across the web — locally, privately.',
  icons: {
    16: 'public/icons/icon16.png',
    32: 'public/icons/icon32.png',
    48: 'public/icons/icon48.png',
    128: 'public/icons/icon128.png',
  },
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'Personal Video Library',
    default_icon: {
      16: 'public/icons/icon16.png',
      32: 'public/icons/icon32.png',
      48: 'public/icons/icon48.png',
      128: 'public/icons/icon128.png',
    },
  },
  options_ui: {
    page: 'src/dashboard/index.html',
    open_in_tab: true,
  },
  background: {
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },
  permissions: ['activeTab', 'scripting', 'contextMenus'],
  commands: {
    'save-current-page': {
      suggested_key: {
        default: 'Alt+Shift+S',
        mac: 'Alt+Shift+S',
      },
      description: 'Save current page to Personal Video Library',
    },
  },
});
