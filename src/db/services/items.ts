import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import type {
  ContentType,
  SavedItem,
  WatchStatus,
} from '../../types/entities';
import { createId } from '../../utils/id';
import { cleanText, titleFallbackFromUrl } from '../../utils/text';
import { parseHttpUrl } from '../../utils/url';
import { deriveSource } from '../../services/sources/deriveSource';
import {
  youtubeContentTypeHint,
  youtubeThumbnailUrl,
} from '../../services/metadata/providers/youtube';
import { normaliseUrl } from '../../services/url/normalise';

/**
 * Saved-item persistence (DATABASE_SCHEMA §4.1).
 *
 * Saving a valid URL NEVER depends on metadata: every metadata field is
 * optional, falls back to URL-derived values, and remains editable later.
 * Duplicate protection is enforced by the unique `normalisedUrl` index
 * plus a lookup inside the write transaction.
 */

export interface SaveItemInput {
  originalUrl: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  creator?: string;
  durationSeconds?: number;
  contentType?: ContentType;
  contentTypeHint?: ContentType;
  watchStatus?: WatchStatus;
  isArchived?: boolean;
  notes?: string;
  /** True when saved from a loaded page (popup/shortcut/page menu);
   * false for manual pasted URLs and context-menu link targets. */
  fromPage?: boolean;
  classificationConfidence?: 'high' | 'medium' | 'low';
  classificationReasons?: string[];
  classificationSource?: 'auto' | 'user';
  seriesName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseYear?: number;
}

export type SaveItemResult =
  | { status: 'saved'; itemId: string; item: SavedItem }
  | { status: 'duplicate'; itemId: string; item: SavedItem };

export interface UpdateItemPatch {
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  creator?: string;
  durationSeconds?: number;
  contentType?: ContentType;
  watchStatus?: WatchStatus;
  isArchived?: boolean;
  notes?: string;
  seriesId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

function sanitiseDuration(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value);
}

function sanitiseThumbnail(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return parseHttpUrl(value) ? value.trim() : undefined;
}

function resolveContentType(
  input: SaveItemInput,
  url: URL,
): ContentType {
  return (
    input.contentType ??
    input.contentTypeHint ??
    youtubeContentTypeHint(url) ??
    'bookmark'
  );
}

export async function saveItem(
  input: SaveItemInput,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SaveItemResult> {
  const parsed = parseHttpUrl(input.originalUrl);
  if (!parsed) {
    throw new Error('Only valid http/https URLs can be saved.');
  }
  const originalUrl = input.originalUrl.trim();
  const normalisedUrl = normaliseUrl(parsed);
  const source = deriveSource(parsed);
  const now = Date.now();
  const item: SavedItem = {
    id: createId(),
    originalUrl,
    normalisedUrl,
    title: cleanText(input.title) ?? titleFallbackFromUrl(parsed),
    description: cleanText(input.description),
    // Page metadata wins; for YouTube URLs with no extracted thumbnail
    // (manual/link saves) fall back to the deterministic hqdefault URL
    // derived from the video ID. Still just a URL — no image is fetched
    // or stored by the save pipeline.
    thumbnailUrl: sanitiseThumbnail(input.thumbnailUrl) ?? youtubeThumbnailUrl(parsed),
    creator: cleanText(input.creator),
    durationSeconds: sanitiseDuration(input.durationSeconds),
    sourceKey: source.sourceKey,
    sourceName: source.sourceName,
    sourceHostname: source.sourceHostname,
    contentType: resolveContentType(input, parsed),
    watchStatus: input.watchStatus ?? 'want-to-watch',
    isArchived: input.isArchived ?? false,
    notes: cleanText(input.notes),
    seasonNumber: input.seasonNumber,
    episodeNumber: input.episodeNumber,
    releaseYear: input.releaseYear,
    classificationConfidence: input.classificationConfidence,
    classificationReasons: input.classificationReasons,
    classificationSource: input.classificationSource ?? (
      input.classificationConfidence ? 'auto' : undefined
    ),
    createdAt: now,
    updatedAt: now,
  };

  let result: SaveItemResult | undefined;
  await database.transaction('rw', database.items, async () => {
    const existing = await database.items
      .where('normalisedUrl')
      .equals(normalisedUrl)
      .first();
    if (existing) {
      result = { status: 'duplicate', itemId: existing.id, item: existing };
      return;
    }
    try {
      await database.items.add(item);
      result = { status: 'saved', itemId: item.id, item };
    } catch (error) {
      // Lost a race against the unique index: resolve as the existing item.
      if (error instanceof Error && error.name === 'ConstraintError') {
        const winner = await database.items
          .where('normalisedUrl')
          .equals(normalisedUrl)
          .first();
        if (winner) {
          result = { status: 'duplicate', itemId: winner.id, item: winner };
          return;
        }
      }
      throw error;
    }
  });
  if (!result) throw new Error('Save did not complete.');
  return result;
}

/** Manual dashboard entry: URL (+ optional user title), no extraction. */
export async function saveManualUrl(
  input: { url: string; title?: string },
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SaveItemResult> {
  return saveItem(
    {
      originalUrl: input.url,
      title: input.title,
      fromPage: false,
      contentTypeHint: 'bookmark',
      classificationConfidence: 'low',
      classificationReasons: ['No reliable page media signal; manual URL needs confirmation'],
      classificationSource: 'auto',
    },
    database,
  );
}

export async function getItem(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem | undefined> {
  return database.items.get(id);
}

export async function listAllItems(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem[]> {
  return database.items.orderBy('createdAt').reverse().toArray();
}

export async function recentItems(
  limit = 5,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem[]> {
  return database.items.orderBy('createdAt').reverse().limit(limit).toArray();
}

export async function itemsBySource(
  sourceKey: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem[]> {
  const items = await database.items
    .where('sourceKey')
    .equals(sourceKey)
    .toArray();
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updateItem(
  id: string,
  patch: UpdateItemPatch,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem> {
  let updated: SavedItem | undefined;
  await database.transaction('rw', database.items, async () => {
    const existing = await database.items.get(id);
    if (!existing) throw new Error('Saved item not found.');
    updated = {
      ...existing,
      title: patch.title !== undefined ? (cleanText(patch.title) ?? existing.title) : existing.title,
      description:
        patch.description !== undefined ? cleanText(patch.description) : existing.description,
      thumbnailUrl:
        patch.thumbnailUrl !== undefined
          ? sanitiseThumbnail(patch.thumbnailUrl)
          : existing.thumbnailUrl,
      creator: patch.creator !== undefined ? cleanText(patch.creator) : existing.creator,
      durationSeconds:
        patch.durationSeconds !== undefined
          ? sanitiseDuration(patch.durationSeconds)
          : existing.durationSeconds,
      contentType: patch.contentType ?? existing.contentType,
      watchStatus: patch.watchStatus ?? existing.watchStatus,
      isArchived: patch.isArchived ?? existing.isArchived,
      notes: patch.notes !== undefined ? cleanText(patch.notes) : existing.notes,
      seriesId: patch.seriesId !== undefined ? patch.seriesId : existing.seriesId,
      seasonNumber:
        patch.seasonNumber !== undefined ? patch.seasonNumber : existing.seasonNumber,
      episodeNumber:
        patch.episodeNumber !== undefined ? patch.episodeNumber : existing.episodeNumber,
      updatedAt: Date.now(),
    };
    await database.items.put(updated);
  });
  if (!updated) throw new Error('Saved item not found.');
  return updated;
}

export async function setWatchStatus(
  id: string,
  watchStatus: WatchStatus,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem> {
  return updateItem(id, { watchStatus }, database);
}

export async function reclassifyItem(
  id: string,
  contentType: ContentType,
  detachSeriesConfirmed = false,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem> {
  const seriesCompatible = contentType === 'tv-series' || contentType === 'anime';
  let result: SavedItem | undefined;
  await database.transaction('rw', [database.items, database.series], async () => {
    const item = await database.items.get(id);
    if (!item) throw new Error('Saved item not found.');
    if (item.seriesId && !seriesCompatible && !detachSeriesConfirmed) {
      throw new Error('This item belongs to a series. Confirm series detachment before reclassifying it.');
    }
    const updated: SavedItem = {
      ...item,
      contentType,
      classificationConfidence: 'high',
      classificationReasons: ['User-confirmed content type'],
      classificationSource: 'user',
      seriesId: item.seriesId && seriesCompatible ? item.seriesId : undefined,
      seasonNumber:
        item.seriesId && seriesCompatible ? item.seasonNumber : undefined,
      episodeNumber:
        item.seriesId && seriesCompatible ? item.episodeNumber : undefined,
      updatedAt: Date.now(),
    };
    await database.items.put(updated);
    result = updated;
  });
  if (!result) throw new Error('Saved item not found.');
  return result;
}

export interface RefreshMetadataInput {
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  creator?: string;
  durationSeconds?: number;
  contentTypeHint?: ContentType;
}

/**
 * Explicit metadata refresh (SPEC FR-11): updates ONLY extraction-sourced
 * fields from a freshly extracted page. User-owned data — tags,
 * collections, notes, watch status, archived flag, series membership,
 * original URL, timestamps — is preserved untouched.
 */
export async function refreshItemMetadata(
  id: string,
  metadata: RefreshMetadataInput,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem> {
  let updated: SavedItem | undefined;
  await database.transaction('rw', database.items, async () => {
    const existing = await database.items.get(id);
    if (!existing) throw new Error('Saved item not found.');
    updated = {
      ...existing,
      title: cleanText(metadata.title) ?? existing.title,
      description: cleanText(metadata.description) ?? existing.description,
      thumbnailUrl: sanitiseThumbnail(metadata.thumbnailUrl) ?? existing.thumbnailUrl,
      creator: cleanText(metadata.creator) ?? existing.creator,
      durationSeconds: sanitiseDuration(metadata.durationSeconds) ?? existing.durationSeconds,
      // Automatic refresh never overwrites an explicit user choice.
      contentType:
        existing.classificationSource === 'user'
          ? existing.contentType
          : (metadata.contentTypeHint ?? existing.contentType),
      classificationSource: existing.classificationSource ?? (
        metadata.contentTypeHint ? 'auto' : undefined
      ),
      updatedAt: Date.now(),
    };
    await database.items.put(updated);
  });
  if (!updated) throw new Error('Saved item not found.');
  return updated;
}

/**
 * Deletes items and their join rows in ONE transaction (bulk deletion,
 * Phase 2.1). Unknown IDs are skipped. Series and collections/tags
 * themselves are never deleted as a side effect, and no itemTags /
 * itemCollections rows are left orphaned. Returns the number deleted.
 */
export async function deleteItems(
  ids: string[],
  database: PersonalLibraryDatabase = defaultDb,
): Promise<number> {
  const uniqueIds = [...new Set(ids)];
  let deleted = 0;
  await database.transaction(
    'rw',
    [database.items, database.itemTags, database.itemCollections],
    async () => {
      for (const id of uniqueIds) {
        const existed = (await database.items.get(id)) !== undefined;
        if (!existed) continue;
        await database.itemTags.where('itemId').equals(id).delete();
        await database.itemCollections.where('itemId').equals(id).delete();
        await database.items.delete(id);
        deleted += 1;
      }
    },
  );
  return deleted;
}

/** Deletes one item and its join rows in one transaction. */
export async function deleteItem(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<boolean> {
  return (await deleteItems([id], database)) > 0;
}
