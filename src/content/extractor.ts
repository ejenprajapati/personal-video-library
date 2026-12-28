import { extractMetadata } from '../services/metadata/extract';
import type { MetadataMessage } from '../types/messages';

/**
 * On-action content extractor (ARCHITECTURE §4.4/§6.4).
 *
 * Injected by the background worker via chrome.scripting ONLY when the user
 * saves. Standalone IIFE bundle: reads public page metadata and messages it
 * back. It never touches IndexedDB, never modifies the host page, never
 * fetches the network, and never throws into the save pipeline.
 *
 * The worker sets `globalThis.__pvlRequestId` via a preceding func injection
 * so the reply can be correlated with the pending save.
 */

interface PvlGlobal {
  __pvlRequestId?: string;
}

(() => {
  try {
    const requestId = (globalThis as PvlGlobal).__pvlRequestId ?? '';
    const url = globalThis.location.href;
    let metadata: MetadataMessage['metadata'] = {};
    try {
      metadata = extractMetadata(globalThis.document, url);
    } catch {
      metadata = {};
    }
    const message: MetadataMessage = { type: 'PVL_METADATA', requestId, url, metadata };
    const sent = chrome.runtime.sendMessage(message) as unknown;
    if (sent instanceof Promise) {
      sent.catch(() => undefined);
    }
  } catch {
    // Saving proceeds from URL/title fallback in the worker.
  }
})();

export {};
