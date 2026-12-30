import { db as defaultDb, type PersonalLibraryDatabase } from '../../db/database';
import {
  BACKUP_FORMAT,
  CURRENT_BACKUP_VERSION,
  type BackupFileV2,
  type SerializedSavedItem,
  type SerializedUserPreferences,
} from '../../types/backup';
import type { SavedItem, SavedViewFilterConfig, UserPreferences } from '../../types/entities';
import { createId } from '../../utils/id';
import { normaliseNameKey } from '../../utils/text';
import { validateBackupJson } from './validate';
import type { BackupPreview, ImportMode, ImportReport } from './types';

function omitUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out = {} as Record<string, unknown>;
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

function byCreatedThenId<T extends { createdAt: number; id: string }>(a: T, b: T): number {
  return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}

function serializeItem(item: SavedItem): SerializedSavedItem {
  return omitUndefined({
    id: item.id,
    originalUrl: item.originalUrl,
    normalisedUrl: item.normalisedUrl,
    title: item.title,
    description: item.description,
    thumbnailUrl: item.thumbnailUrl,
    creator: item.creator,
    durationSeconds: item.durationSeconds,
    sourceKey: item.sourceKey,
    sourceName: item.sourceName,
    sourceHostname: item.sourceHostname,
    contentType: item.contentType,
    libraryId: item.libraryId,
    watchStatus: item.watchStatus,
    isArchived: item.isArchived,
    notes: item.notes,
    seriesId: item.seriesId,
    seasonNumber: item.seasonNumber,
    episodeNumber: item.episodeNumber,
    releaseYear: item.releaseYear,
    classificationConfidence: item.classificationConfidence,
    classificationReasons: item.classificationReasons,
    classificationSource: item.classificationSource,
    createdAt: new Date(item.createdAt).toISOString(),
    updatedAt: new Date(item.updatedAt).toISOString(),
  }) as SerializedSavedItem;
}

function serializePreferences(prefs: UserPreferences | undefined): SerializedUserPreferences | null {
  if (!prefs) return null;
  return omitUndefined({
    id: prefs.id,
    viewMode: prefs.viewMode,
    defaultSort: prefs.defaultSort,
    smartTagsEnabled: prefs.smartTagsEnabled,
    sidebarCollapsed: prefs.sidebarCollapsed,
    theme: prefs.theme,
    cardSize: prefs.cardSize,
    maxColumns: prefs.maxColumns,
    lastExportedAt:
      prefs.lastExportedAt !== undefined ? new Date(prefs.lastExportedAt).toISOString() : undefined,
    createdAt: new Date(prefs.createdAt).toISOString(),
    updatedAt: new Date(prefs.updatedAt).toISOString(),
  }) as SerializedUserPreferences;
}

export async function exportBackupJson(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<{ json: string; envelope: BackupFileV2; counts: { items: number; collections: number; tags: number; series: number; libraries: number; savedViews: number } }> {
  const snapshot = await database.transaction(
    'r',
    [
      database.items,
      database.collections,
      database.tags,
      database.series,
      database.itemTags,
      database.itemCollections,
      database.libraries,
      database.savedViews,
      database.preferences,
    ],
    async () => {
      const [
        items,
        collections,
        tags,
        series,
        itemTags,
        itemCollections,
        libraries,
        savedViews,
        preferences,
      ] = await Promise.all([
        database.items.toArray(),
        database.collections.toArray(),
        database.tags.toArray(),
        database.series.toArray(),
        database.itemTags.toArray(),
        database.itemCollections.toArray(),
        database.libraries.toArray(),
        database.savedViews.toArray(),
        database.preferences.get('preferences'),
      ]);
      return {
        items: items.sort(byCreatedThenId),
        collections: collections.sort(byCreatedThenId),
        tags: tags.sort(byCreatedThenId),
        series: series.sort(byCreatedThenId),
        itemTags: itemTags.sort(
          (a, b) => a.itemId.localeCompare(b.itemId) || a.tagId.localeCompare(b.tagId),
        ),
        itemCollections: itemCollections.sort(
          (a, b) =>
            a.itemId.localeCompare(b.itemId) || a.collectionId.localeCompare(b.collectionId),
        ),
        libraries: libraries.sort(byCreatedThenId),
        savedViews: savedViews.sort(byCreatedThenId),
        preferences,
      };
    },
  );

  const envelope: BackupFileV2 = {
    format: BACKUP_FORMAT,
    version: CURRENT_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      items: snapshot.items.map(serializeItem),
      collections: snapshot.collections.map((row) => ({
        id: row.id,
        name: row.name,
        normalisedName: row.normalisedName,
        createdAt: new Date(row.createdAt).toISOString(),
        updatedAt: new Date(row.updatedAt).toISOString(),
      })),
      tags: snapshot.tags.map((row) => ({
        id: row.id,
        name: row.name,
        normalisedName: row.normalisedName,
        createdAt: new Date(row.createdAt).toISOString(),
      })),
      series: snapshot.series.map((row) =>
        omitUndefined({
          id: row.id,
          title: row.title,
          thumbnailUrl: row.thumbnailUrl,
          description: row.description,
          sourceKey: row.sourceKey,
          sourceName: row.sourceName,
          sourceHostname: row.sourceHostname,
          contentType: row.contentType,
          createdAt: new Date(row.createdAt).toISOString(),
          updatedAt: new Date(row.updatedAt).toISOString(),
        }),
      ),
      itemTags: snapshot.itemTags.map((row) => ({
        itemId: row.itemId,
        tagId: row.tagId,
        origin: row.origin,
        createdAt: new Date(row.createdAt).toISOString(),
      })),
      itemCollections: snapshot.itemCollections.map((row) => ({
        itemId: row.itemId,
        collectionId: row.collectionId,
        createdAt: new Date(row.createdAt).toISOString(),
      })),
      libraries: snapshot.libraries.map((row) =>
        omitUndefined({
          id: row.id,
          name: row.name,
          normalisedName: row.normalisedName,
          kind: row.kind,
          builtinType: row.builtinType,
          description: row.description,
          visible: row.visible,
          sortOrder: row.sortOrder,
          createdAt: new Date(row.createdAt).toISOString(),
          updatedAt: new Date(row.updatedAt).toISOString(),
        }),
      ),
      savedViews: snapshot.savedViews.map((row) =>
        omitUndefined({
          id: row.id,
          name: row.name,
          normalisedName: row.normalisedName,
          kind: row.kind,
          builtinKey: row.builtinKey,
          visible: row.visible,
          filters: row.filters,
          sortOrder: row.sortOrder,
          createdAt: new Date(row.createdAt).toISOString(),
          updatedAt: new Date(row.updatedAt).toISOString(),
        }),
      ),
      preferences: serializePreferences(snapshot.preferences),
    },
  };

  return {
    json: JSON.stringify(envelope, null, 2),
    envelope,
    counts: {
      items: snapshot.items.length,
      collections: snapshot.collections.length,
      tags: snapshot.tags.length,
      series: snapshot.series.length,
      libraries: snapshot.libraries.length,
      savedViews: snapshot.savedViews.length,
    },
  };
}

/** Read-only validation + overlap preview against the live database. */
export async function previewBackupImport(
  rawJson: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<BackupPreview> {
  const validation = validateBackupJson(rawJson);
  if (!validation.valid || !validation.data) {
    return {
      valid: false,
      sourceVersion: validation.sourceVersion,
      errors: validation.errors,
      warnings: validation.warnings,
      canReplace: false,
    };
  }
  const { data } = validation;
  const existingUrls = new Set(
    (await database.items.toArray())
      .map((item) => item.normalisedUrl)
      .filter((url): url is string => Boolean(url)),
  );
  const uniqueFileUrls = new Set<string>();
  let duplicateItems = 0;
  let newItems = 0;
  for (const item of data.items) {
    const key = item.normalisedUrl;
    if (!key) {
      newItems += 1;
      continue;
    }
    if (uniqueFileUrls.has(key)) continue;
    uniqueFileUrls.add(key);
    if (existingUrls.has(key)) duplicateItems += 1;
    else newItems += 1;
  }

  return {
    valid: true,
    sourceVersion: data.sourceVersion,
    exportedAt: data.exportedAt,
    counts: {
      items: data.items.length,
      collections: data.collections.length,
      tags: data.tags.length,
      series: data.series.length,
      itemTags: data.itemTags.length,
      itemCollections: data.itemCollections.length,
      libraries: data.libraries.length,
      savedViews: data.savedViews.length,
      hasPreferences: data.preferences !== null,
    },
    newItems,
    duplicateItems,
    duplicateItemsInFile: data.duplicateItemUrlsInFile.length,
    errors: [],
    warnings: validation.warnings,
    canReplace: data.duplicateItemUrlsInFile.length === 0,
  };
}

function remapViewFilters(
  filters: SavedViewFilterConfig,
  libraryMap: Map<string, string>,
  collectionMap: Map<string, string>,
  tagMap: Map<string, string>,
): SavedViewFilterConfig {
  const out: SavedViewFilterConfig = { ...filters };
  if (out.libraryId) {
    const mapped = libraryMap.get(out.libraryId);
    if (mapped) out.libraryId = mapped;
    else delete out.libraryId;
  }
  if (out.collectionId) {
    const mapped = collectionMap.get(out.collectionId);
    if (mapped) out.collectionId = mapped;
    else delete out.collectionId;
  }
  if (out.tagId) {
    const mapped = tagMap.get(out.tagId);
    if (mapped) out.tagId = mapped;
    else delete out.tagId;
  }
  return out;
}

/**
 * Applies a validated backup inside a single atomic Dexie rw transaction.
 * Rejects invalid input before any database write.
 */
export async function importBackupJson(
  rawJson: string,
  mode: ImportMode,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<ImportReport> {
  const validation = validateBackupJson(rawJson);
  if (!validation.valid || !validation.data) {
    throw new Error(validation.errors[0] ?? 'Backup validation failed.');
  }
  const { data } = validation;
  if (mode === 'replace' && data.duplicateItemUrlsInFile.length > 0) {
    throw new Error(
      'Cannot replace library: backup file contains duplicate URLs. Use Merge mode instead.',
    );
  }

  const report: ImportReport = {
    mode,
    sourceVersion: data.sourceVersion,
    importedItems: 0,
    skippedDuplicateItems: 0,
    collectionsAdded: 0,
    collectionsReused: 0,
    tagsAdded: 0,
    tagsReused: 0,
    seriesAdded: 0,
    seriesReused: 0,
    librariesAdded: 0,
    librariesReused: 0,
    savedViewsAdded: 0,
    savedViewsReused: 0,
    itemTagsAdded: 0,
    itemCollectionsAdded: 0,
    warnings: [...validation.warnings],
  };

  await database.transaction(
    'rw',
    [
      database.items,
      database.collections,
      database.tags,
      database.series,
      database.itemTags,
      database.itemCollections,
      database.libraries,
      database.savedViews,
      database.preferences,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          database.items.clear(),
          database.collections.clear(),
          database.tags.clear(),
          database.series.clear(),
          database.itemTags.clear(),
          database.itemCollections.clear(),
          database.libraries.clear(),
          database.savedViews.clear(),
          database.preferences.clear(),
        ]);

        if (data.libraries.length > 0) await database.libraries.bulkAdd(data.libraries);
        if (data.savedViews.length > 0) await database.savedViews.bulkAdd(data.savedViews);
        if (data.collections.length > 0) await database.collections.bulkAdd(data.collections);
        if (data.tags.length > 0) await database.tags.bulkAdd(data.tags);
        if (data.series.length > 0) await database.series.bulkAdd(data.series);
        if (data.items.length > 0) await database.items.bulkAdd(data.items);
        if (data.itemTags.length > 0) await database.itemTags.bulkAdd(data.itemTags);
        if (data.itemCollections.length > 0) {
          await database.itemCollections.bulkAdd(data.itemCollections);
        }
        if (data.preferences) await database.preferences.put(data.preferences);

        report.librariesAdded = data.libraries.length;
        report.savedViewsAdded = data.savedViews.length;
        report.collectionsAdded = data.collections.length;
        report.tagsAdded = data.tags.length;
        report.seriesAdded = data.series.length;
        report.importedItems = data.items.length;
        report.itemTagsAdded = data.itemTags.length;
        report.itemCollectionsAdded = data.itemCollections.length;
        return;
      }

      // MERGE mode (default): reuse matching records, skip duplicate URLs,
      // preserve current preferences, and remap all IDs atomically.
      const [
        existingLibraries,
        existingViews,
        existingCollections,
        existingTags,
        existingSeries,
        existingItems,
        existingItemTags,
        existingItemCollections,
      ] = await Promise.all([
        database.libraries.toArray(),
        database.savedViews.toArray(),
        database.collections.toArray(),
        database.tags.toArray(),
        database.series.toArray(),
        database.items.toArray(),
        database.itemTags.toArray(),
        database.itemCollections.toArray(),
      ]);

      const libraryMap = new Map<string, string>();
      const existingLibraryIds = new Set(existingLibraries.map((row) => row.id));
      const existingLibraryByName = new Map(
        existingLibraries.map((row) => [row.normalisedName, row]),
      );
      for (const lib of data.libraries) {
        const byId = existingLibraries.find((row) => row.id === lib.id);
        const byName = existingLibraryByName.get(lib.normalisedName);
        if (byId && lib.kind === 'builtin') {
          libraryMap.set(lib.id, byId.id);
          report.librariesReused += 1;
        } else if (byName) {
          libraryMap.set(lib.id, byName.id);
          report.librariesReused += 1;
        } else {
          const targetId = existingLibraryIds.has(lib.id) ? createId() : lib.id;
          existingLibraryIds.add(targetId);
          const created = { ...lib, id: targetId };
          await database.libraries.add(created);
          existingLibraryByName.set(created.normalisedName, created);
          libraryMap.set(lib.id, targetId);
          report.librariesAdded += 1;
        }
      }

      const collectionMap = new Map<string, string>();
      const existingCollectionIds = new Set(existingCollections.map((row) => row.id));
      const existingCollectionByName = new Map(
        existingCollections.map((row) => [row.normalisedName, row]),
      );
      for (const col of data.collections) {
        const match = existingCollectionByName.get(col.normalisedName);
        if (match) {
          collectionMap.set(col.id, match.id);
          report.collectionsReused += 1;
        } else {
          const targetId = existingCollectionIds.has(col.id) ? createId() : col.id;
          existingCollectionIds.add(targetId);
          const created = { ...col, id: targetId };
          await database.collections.add(created);
          existingCollectionByName.set(created.normalisedName, created);
          collectionMap.set(col.id, targetId);
          report.collectionsAdded += 1;
        }
      }

      const tagMap = new Map<string, string>();
      const existingTagIds = new Set(existingTags.map((row) => row.id));
      const existingTagByName = new Map(
        existingTags.map((row) => [row.normalisedName, row]),
      );
      for (const tag of data.tags) {
        const match = existingTagByName.get(tag.normalisedName);
        if (match) {
          tagMap.set(tag.id, match.id);
          report.tagsReused += 1;
        } else {
          const targetId = existingTagIds.has(tag.id) ? createId() : tag.id;
          existingTagIds.add(targetId);
          const created = { ...tag, id: targetId };
          await database.tags.add(created);
          existingTagByName.set(created.normalisedName, created);
          tagMap.set(tag.id, targetId);
          report.tagsAdded += 1;
        }
      }

      const existingViewIds = new Set(existingViews.map((row) => row.id));
      const existingViewByName = new Map(
        existingViews.map((row) => [row.normalisedName, row]),
      );
      for (const view of data.savedViews) {
        const byId = existingViews.find((row) => row.id === view.id);
        const byName = existingViewByName.get(view.normalisedName);
        if ((byId && view.kind === 'system') || byName) {
          report.savedViewsReused += 1;
        } else {
          const targetId = existingViewIds.has(view.id) ? createId() : view.id;
          existingViewIds.add(targetId);
          const created = {
            ...view,
            id: targetId,
            filters: remapViewFilters(view.filters, libraryMap, collectionMap, tagMap),
          };
          await database.savedViews.add(created);
          existingViewByName.set(created.normalisedName, created);
          report.savedViewsAdded += 1;
        }
      }

      const seriesMap = new Map<string, string>();
      const existingSeriesById = new Map(existingSeries.map((row) => [row.id, row]));
      const existingSeriesIds = new Set(existingSeries.map((row) => row.id));
      for (const entry of data.series) {
        const sameId = existingSeriesById.get(entry.id);
        if (
          sameId &&
          normaliseNameKey(sameId.title) === normaliseNameKey(entry.title)
        ) {
          seriesMap.set(entry.id, sameId.id);
          report.seriesReused += 1;
        } else {
          const targetId = existingSeriesIds.has(entry.id) ? createId() : entry.id;
          existingSeriesIds.add(targetId);
          const created = { ...entry, id: targetId };
          await database.series.add(created);
          existingSeriesById.set(targetId, created);
          seriesMap.set(entry.id, targetId);
          report.seriesAdded += 1;
        }
      }

      const existingItemIds = new Set(existingItems.map((row) => row.id));
      const existingUrls = new Set(
        existingItems
          .map((row) => row.normalisedUrl)
          .filter((url): url is string => Boolean(url)),
      );
      const itemMap = new Map<string, string>();
      const skippedItemIds = new Set<string>();
      const seenIncomingUrls = new Set<string>();

      for (const item of data.items) {
        const urlKey = item.normalisedUrl;
        if (urlKey && (existingUrls.has(urlKey) || seenIncomingUrls.has(urlKey))) {
          skippedItemIds.add(item.id);
          report.skippedDuplicateItems += 1;
          continue;
        }
        if (urlKey) seenIncomingUrls.add(urlKey);
        const targetLibraryId = libraryMap.get(item.libraryId);
        if (!targetLibraryId) {
          throw new Error(`Unresolved library reference for item "${item.id}".`);
        }
        const targetSeriesId = item.seriesId ? seriesMap.get(item.seriesId) : undefined;
        if (item.seriesId && !targetSeriesId) {
          throw new Error(`Unresolved series reference for item "${item.id}".`);
        }
        const targetId = existingItemIds.has(item.id) ? createId() : item.id;
        existingItemIds.add(targetId);
        await database.items.add({
          ...item,
          id: targetId,
          libraryId: targetLibraryId,
          seriesId: targetSeriesId,
        });
        itemMap.set(item.id, targetId);
        report.importedItems += 1;
      }

      const existingTagPairs = new Set(
        existingItemTags.map((row) => `${row.itemId}\0${row.tagId}`),
      );
      for (const row of data.itemTags) {
        if (skippedItemIds.has(row.itemId)) continue;
        const targetItemId = itemMap.get(row.itemId);
        const targetTagId = tagMap.get(row.tagId);
        if (!targetItemId || !targetTagId) {
          throw new Error('Unresolved tag link during merge.');
        }
        const pairKey = `${targetItemId}\0${targetTagId}`;
        if (existingTagPairs.has(pairKey)) continue;
        existingTagPairs.add(pairKey);
        await database.itemTags.add({
          itemId: targetItemId,
          tagId: targetTagId,
          origin: row.origin,
          createdAt: row.createdAt,
        });
        report.itemTagsAdded += 1;
      }

      const existingCollectionPairs = new Set(
        existingItemCollections.map((row) => `${row.itemId}\0${row.collectionId}`),
      );
      for (const row of data.itemCollections) {
        if (skippedItemIds.has(row.itemId)) continue;
        const targetItemId = itemMap.get(row.itemId);
        const targetCollectionId = collectionMap.get(row.collectionId);
        if (!targetItemId || !targetCollectionId) {
          throw new Error('Unresolved collection link during merge.');
        }
        const pairKey = `${targetItemId}\0${targetCollectionId}`;
        if (existingCollectionPairs.has(pairKey)) continue;
        existingCollectionPairs.add(pairKey);
        await database.itemCollections.add({
          itemId: targetItemId,
          collectionId: targetCollectionId,
          createdAt: row.createdAt,
        });
        report.itemCollectionsAdded += 1;
      }
    },
  );

  return report;
}
