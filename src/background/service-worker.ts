import { getPreferences } from '../db/services/preferences';
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';
import type {
  MetadataMessage,
  SaveResult,
  WorkerRequest,
} from '../types/messages';
import { createId } from '../utils/id';
import {
  handleMetadataMessage,
  openDashboardWithError,
  openTaggingPage,
  saveActiveTab,
  saveLinkUrl,
} from './savePipeline';

/**
 * Background service worker (ARCHITECTURE §4.1): thin, event-driven,
 * stateless between events. All listeners are registered synchronously at
 * module top level so they are re-registered on every worker wake.
 * No keep-alive mechanisms; callers own their response timeouts (§6.5).
 */

const MENU_SAVE_PAGE = 'pvl-save-page';
const MENU_SAVE_LINK = 'pvl-save-link';
const COMMAND_SAVE_PAGE = 'save-current-page';

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    try {
      await chrome.contextMenus.removeAll();
    } catch {
      // removeAll may reject in older contexts; creation below still runs.
    }
    chrome.contextMenus.create({
      id: MENU_SAVE_PAGE,
      title: 'Save page to Personal Video Library',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: MENU_SAVE_LINK,
      title: 'Save link to Personal Video Library',
      contexts: ['link'],
    });
    await getPreferences().catch(() => undefined);
    await ensureDefaultLibrariesAndViews().catch(() => undefined);
  })();
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== COMMAND_SAVE_PAGE) return;
  void (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    const result = await saveActiveTab(tab.id, createId(), 'keyboard');
    if (result.status === 'error') {
      await openDashboardWithError(result.message);
    } else {
      // Confirmed persistence: new saves open tagging; duplicates open the
      // already-saved page (no tag suggestions, no new-save banner).
      await openTaggingPage(result.itemId, result.status === 'duplicate');
    }
  })();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void (async () => {
    if (info.menuItemId === MENU_SAVE_PAGE) {
      if (!tab?.id) return;
      const result = await saveActiveTab(tab.id, createId(), 'context-menu-page');
      if (result.status === 'error') {
        await openDashboardWithError(result.message);
      } else if (result.status === 'duplicate') {
        await openTaggingPage(result.itemId, true);
      } else {
        // Context-menu uncertain saves are still opened for a one-time
        // classification choice, while confident saves remain interaction-free.
        const { getItem } = await import('../db/services/items');
        const item = await getItem(result.itemId).catch(() => undefined);
        if (item?.classificationConfidence === 'low') {
          await openTaggingPage(result.itemId);
        }
      }
      return;
    }
    if (info.menuItemId === MENU_SAVE_LINK) {
      // The link target is the item to save — never info.tab.url (§6.4.2).
      const result = await saveLinkUrl(info.linkUrl ?? '', createId(), tab?.id);
      if (result.status === 'error') {
        await openDashboardWithError(result.message);
      } else if (result.status === 'duplicate') {
        await openTaggingPage(result.itemId, true);
      } else {
        const { getItem } = await import('../db/services/items');
        const item = await getItem(result.itemId).catch(() => undefined);
        if (item?.classificationConfidence === 'low') {
          await openTaggingPage(result.itemId);
        }
      }
    }
  })();
});

chrome.runtime.onMessage.addListener(
  (message: unknown, sender, sendResponse) => {
    const messageType = (message as { type?: unknown } | null)?.type;

    if (messageType === 'PVL_METADATA') {
      handleMetadataMessage(message as MetadataMessage, sender.tab?.id);
      return false;
    }

    if (messageType === 'PVL_PING') {
      sendResponse({ ok: true });
      return false;
    }

    if (messageType === 'PVL_SAVE_ACTIVE_TAB') {
      const { requestId, source, refresh } = message as Extract<
        WorkerRequest,
        { type: 'PVL_SAVE_ACTIVE_TAB' }
      >;
      void (async () => {
        let result: SaveResult;
        const [tab] = await chrome.tabs
          .query({ active: true, currentWindow: true })
          .catch(() => []);
        if (!tab?.id) {
          result = {
            status: 'error',
            requestId,
            message: 'No active tab is available to save.',
          };
        } else {
          result = await saveActiveTab(tab.id, requestId, source, refresh ?? false);
        }
        sendResponse(result);
      })();
      return true; // async response; the CALLER owns the timeout (§6.5)
    }

    if (messageType === 'PVL_SAVE_LINK') {
      const { requestId, linkUrl, tabId } = message as Extract<
        WorkerRequest,
        { type: 'PVL_SAVE_LINK' }
      >;
      void (async () => {
        const result = await saveLinkUrl(linkUrl, requestId, tabId);
        sendResponse(result);
      })();
      return true;
    }

    return false;
  },
);
