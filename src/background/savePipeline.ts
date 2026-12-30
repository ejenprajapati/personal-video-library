import { refreshItemMetadata, saveItem } from '../db/services/items';
import { findByUrl } from '../services/duplicates/find';
import type { ExtractedMetadata } from '../types/entities';
import type { MetadataMessage, SaveResult, SaveSource } from '../types/messages';
import { cleanText } from '../utils/text';
import { parseHttpUrl } from '../utils/url';

/**
 * Save orchestration for the background worker (ARCHITECTURE §6.4–§6.5).
 *
 * Saving a valid URL never depends on extraction: injection failures,
 * timeouts, and mismatches all degrade to fallback metadata. The worker's
 * internal metadata wait is best-effort only — callers own their timeout
 * and treat a lost reply as an unknown outcome, resolved idempotently by
 * the unique normalisedUrl index.
 */

export const CONTENT_SCRIPT_PATH = 'content/extractor.js';
const METADATA_WAIT_MS = 3000;

interface PendingMetadata {
  tabId: number;
  resolve: (message: MetadataMessage | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pendingByRequestId = new Map<string, PendingMetadata>();

/** Route a PVL_METADATA message to its pending save, if any. */
export function handleMetadataMessage(
  message: MetadataMessage,
  senderTabId: number | undefined,
): boolean {
  let entry = pendingByRequestId.get(message.requestId);
  if (!entry && senderTabId !== undefined) {
    for (const [key, candidate] of pendingByRequestId) {
      if (candidate.tabId === senderTabId) {
        entry = candidate;
        pendingByRequestId.delete(key);
        break;
      }
    }
  }
  if (!entry) return false;
  clearTimeout(entry.timer);
  pendingByRequestId.delete(message.requestId);
  entry.resolve(message);
  return true;
}

async function injectExtractor(
  tabId: number,
  requestId: string,
): Promise<MetadataMessage | null> {
  return new Promise<MetadataMessage | null>((resolve) => {
    const timer = setTimeout(() => {
      pendingByRequestId.delete(requestId);
      resolve(null);
    }, METADATA_WAIT_MS);
    pendingByRequestId.set(requestId, { tabId, resolve, timer });

    void (async () => {
      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          func: (id: string) => {
            (globalThis as { __pvlRequestId?: string }).__pvlRequestId = id;
          },
          args: [requestId],
        });
        await chrome.scripting.executeScript({
          target: { tabId },
          files: [chrome.runtime.getURL(CONTENT_SCRIPT_PATH)],
        });
      } catch {
        const entry = pendingByRequestId.get(requestId);
        if (entry) {
          clearTimeout(entry.timer);
          pendingByRequestId.delete(requestId);
          resolve(null);
        }
      }
    })();
  });
}

function errorResult(requestId: string, message: string): SaveResult {
  return { status: 'error', requestId, message };
}

async function persist(
  requestId: string,
  input: Parameters<typeof saveItem>[0],
  refresh = false,
): Promise<SaveResult> {
  try {
    const result = await saveItem(input);
    if (result.status === 'duplicate' && refresh) {
      // Explicit user refresh: extraction fields only, user data preserved.
      await refreshItemMetadata(result.itemId, {
        title: input.title,
        description: input.description,
        thumbnailUrl: input.thumbnailUrl,
        creator: input.creator,
        durationSeconds: input.durationSeconds,
        contentTypeHint: input.contentTypeHint,
      });
      return { status: 'saved', requestId, itemId: result.itemId };
    }
    return { status: result.status, requestId, itemId: result.itemId };
  } catch (error) {
    const message =
      error instanceof Error && error.message.includes('http')
        ? 'Only valid http/https URLs can be saved.'
        : 'This page could not be saved. Please try again.';
    return errorResult(requestId, message);
  }
}

/** Popup/shortcut/page-menu save of the tab already being viewed. */
export async function saveActiveTab(
  tabId: number,
  requestId: string,
  source: SaveSource,
  refresh = false,
): Promise<SaveResult> {
  void source;
  let tab: chrome.tabs.Tab | undefined;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    tab = undefined;
  }
  const metadataMessage = await injectExtractor(tabId, requestId);
  const originalUrl = metadataMessage?.url ?? tab?.url ?? '';
  const parsed = parseHttpUrl(originalUrl);
  if (!parsed) {
    return errorResult(
      requestId,
      'This page cannot be saved here. Try opening the video page and saving from the popup.',
    );
  }
  const metadata: ExtractedMetadata = metadataMessage?.metadata ?? {};
  return persist(requestId, {
    originalUrl: parsed.href,
    title: metadata.title ?? cleanText(tab?.title),
    description: metadata.description,
    thumbnailUrl: metadata.thumbnailUrl,
    creator: metadata.creator,
    durationSeconds: metadata.durationSeconds,
    contentTypeHint: metadata.contentTypeHint,
    classificationConfidence: metadata.classificationConfidence ?? (
      metadata.contentTypeHint ? 'medium' : 'low'
    ),
    classificationReasons: metadata.classificationReasons ?? (
      metadata.contentTypeHint ? ['Provider or metadata hint'] : ['No reliable page media signal']
    ),
    classificationSource: 'auto',
    seriesName: metadata.seriesName,
    seasonNumber: metadata.seasonNumber,
    episodeNumber: metadata.episodeNumber,
    releaseYear: metadata.releaseYear,
    fromPage: true,
  }, refresh);
}

/**
 * Context-menu LINK save (ARCHITECTURE §6.4.2): the saved URL is the link
 * target itself. Extraction is attempted only if the target is already
 * loaded in the clicked tab (reply URL must match exactly); otherwise the
 * target is saved with URL-derived fallback metadata. This function never
 * opens, navigates to, or fetches the target.
 */
export async function saveLinkUrl(
  linkUrl: string,
  requestId: string,
  tabId: number | undefined,
): Promise<SaveResult> {
  const parsed = parseHttpUrl(linkUrl);
  if (!parsed) {
    return errorResult(requestId, 'That link has no savable http/https URL.');
  }
  const existing = await findByUrl(parsed.href).catch(() => undefined);
  if (existing) {
    return { status: 'duplicate', requestId, itemId: existing.id };
  }

  let metadata: ExtractedMetadata = {};
  if (tabId !== undefined) {
    const reply = await injectExtractor(tabId, requestId);
    if (reply && parseHttpUrl(reply.url)?.href === parsed.href) {
      metadata = reply.metadata;
    }
  }
  return persist(requestId, {
    originalUrl: linkUrl.trim(),
    title: metadata.title,
    description: metadata.description,
    thumbnailUrl: metadata.thumbnailUrl,
    creator: metadata.creator,
    durationSeconds: metadata.durationSeconds,
    contentTypeHint: metadata.contentTypeHint ?? 'bookmark',
    classificationConfidence: metadata.classificationConfidence ?? 'low',
    classificationReasons: metadata.classificationReasons ?? ['No reliable page media signal'],
    classificationSource: 'auto',
    seriesName: metadata.seriesName,
    seasonNumber: metadata.seasonNumber,
    episodeNumber: metadata.episodeNumber,
    releaseYear: metadata.releaseYear,
    fromPage: false,
  });
}

/**
 * Opens the dashboard tagging interface for a just-saved item (Phase 2.1.1
 * keyboard-shortcut flow). Chrome cannot programmatically open the action
 * popup from the worker, so the tagging UI lives on the dashboard page
 * (`?itemId=&tagging=1` auto-opens it). Callers invoke this ONLY after a
 * confirmed save/duplicate result; a failure to open the page is swallowed
 * here — the item stays saved and suggestions remain in Organize.
 */
export async function openTaggingPage(
  itemId: string,
  duplicate = false,
): Promise<void> {
  try {
    const base = chrome.runtime.getURL('src/dashboard/index.html');
    await chrome.tabs.create({
      url: `${base}?itemId=${encodeURIComponent(itemId)}&tagging=1${duplicate ? '&duplicate=1' : ''}`,
    });
  } catch {
    // Item is already persisted; tagging stays available in Organize.
  }
}

/** Confirmed failures on worker-initiated paths (no calling UI) surface by
 * opening the dashboard with a transient save-error notice (§6.5). */
export async function openDashboardWithError(message: string): Promise<void> {
  try {
    const base = chrome.runtime.getURL('src/dashboard/index.html');
    await chrome.tabs.create({
      url: `${base}?saveError=${encodeURIComponent(message)}`,
    });
  } catch {
    // Nothing else safe to do; the failure is still never reported as success.
  }
}
