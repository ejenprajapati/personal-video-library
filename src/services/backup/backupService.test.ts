import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../../db/database';
import { integrityCheck } from '../../db/services/integrity';
import {
  assignItemToLibrary,
  getItem,
  listAllItems,
  saveItem,
  setWatchStatus,
} from '../../db/services/items';
import {
  createCustomLibrary,
  ensureDefaultLibrariesAndViews,
} from '../../db/services/libraries';
import { createCollection, setItemCollection } from '../../db/services/collections';
import { assignTagByName } from '../../db/services/tags';
import { attachItemToSeries, createSeries } from '../../db/services/series';
import { createSavedView } from '../../db/services/savedViews';
import { updatePreferences } from '../../db/services/preferences';
import { BACKUP_FORMAT } from '../../types/backup';
import {
  exportBackupJson,
  importBackupJson,
  previewBackupImport,
} from './backupService';

let testDb: PersonalLibraryDatabase;
beforeEach(async () => {
  testDb = createDatabase(`pvl-backup-${crypto.randomUUID()}`);
  await ensureDefaultLibrariesAndViews(testDb);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

async function seedRichLibrary(database: PersonalLibraryDatabase) {
  await updatePreferences(
    { viewMode: 'list', cardSize: 'small', maxColumns: 5, theme: 'dark' },
    database,
  );
  const customLib = await createCustomLibrary(
    { name: 'Programming Tutorials', builtinType: 'video', description: 'Code videos' },
    database,
  );
  const item1 = await saveItem(
    {
      originalUrl: 'https://www.youtube.com/watch?v=roundtrip1',
      title: 'TypeScript Generics',
      notes: 'Great section at 12:00',
      contentTypeHint: 'video',
    },
    database,
  );
  await assignItemToLibrary(item1.itemId, customLib.id, false, database);
  await setWatchStatus(item1.itemId, 'watching', database);
  await assignTagByName(item1.itemId, 'TypeScript', 'manual', database);

  const col = await createCollection('Career', database);
  await setItemCollection(item1.itemId, col.id, true, database);

  const series = await createSeries({ title: 'Course Series', contentType: 'tv-series' }, database);
  const ep1 = await saveItem(
    {
      originalUrl: 'https://example.com/ep1',
      title: 'Lesson 1',
      contentTypeHint: 'tv-series',
    },
    database,
  );
  await attachItemToSeries(ep1.itemId, series.id, { seasonNumber: 1, episodeNumber: 1 }, database);

  await createSavedView(
    { name: 'My Tutorials', filters: { libraryId: customLib.id, collectionId: col.id } },
    database,
  );

  return { customLib, item1, ep1, col, series };
}

describe('backupService', () => {
  it('round-trips a full v2 library identically across export -> clear -> replace import', async () => {
    await seedRichLibrary(testDb);
    const firstExport = await exportBackupJson(testDb);

    // Clear every table and restore from JSON.
    await Promise.all(testDb.tables.map((table) => table.clear()));
    expect(await listAllItems(testDb)).toHaveLength(0);

    const report = await importBackupJson(firstExport.json, 'replace', testDb);
    expect(report.mode).toBe('replace');
    expect(report.importedItems).toBe(2);
    expect(report.librariesAdded).toBe(8);
    expect(report.savedViewsAdded).toBe(6);

    const secondExport = await exportBackupJson(testDb);
    expect({ ...secondExport.envelope, exportedAt: 'X' }).toEqual({
      ...firstExport.envelope,
      exportedAt: 'X',
    });

    const integrity = await integrityCheck(testDb);
    expect(integrity.ok).toBe(true);
  });

  it('merges partial overlaps, skips duplicates, reuses names, and preserves current preferences', async () => {
    const existing = await saveItem(
      {
        originalUrl: 'https://www.youtube.com/watch?v=overlap1',
        title: 'Local Title Wins',
        notes: 'Keep my notes',
      },
      testDb,
    );
    await updatePreferences({ viewMode: 'grid', theme: 'light' }, testDb);
    const existingCol = await createCollection('Career', testDb);
    await assignTagByName(existing.itemId, 'TypeScript', 'manual', testDb);

    const otherDb = createDatabase(`pvl-backup-src-${crypto.randomUUID()}`);
    await ensureDefaultLibrariesAndViews(otherDb);
    await updatePreferences({ viewMode: 'list', theme: 'dark' }, otherDb);
    await saveItem(
      {
        originalUrl: 'https://youtu.be/overlap1',
        title: 'Incoming Duplicate',
        notes: 'Should not overwrite',
      },
      otherDb,
    );
    const incomingNew = await saveItem(
      {
        originalUrl: 'https://example.com/brand-new',
        title: 'Brand New Item',
      },
      otherDb,
    );
    const srcCol = await createCollection('Career', otherDb);
    await setItemCollection(incomingNew.itemId, srcCol.id, true, otherDb);
    await assignTagByName(incomingNew.itemId, 'TypeScript', 'manual', otherDb);

    const exported = await exportBackupJson(otherDb);
    otherDb.close();
    await otherDb.delete();

    const preview = await previewBackupImport(exported.json, testDb);
    expect(preview.valid).toBe(true);
    expect(preview.newItems).toBe(1);
    expect(preview.duplicateItems).toBe(1);

    const report = await importBackupJson(exported.json, 'merge', testDb);
    expect(report.importedItems).toBe(1);
    expect(report.skippedDuplicateItems).toBe(1);
    expect(report.collectionsReused).toBe(1);
    expect(report.tagsReused).toBe(1);

    // Local duplicate item and preferences stay untouched.
    const localAfter = await getItem(existing.itemId, testDb);
    expect(localAfter?.title).toBe('Local Title Wins');
    expect(localAfter?.notes).toBe('Keep my notes');
    expect((await testDb.preferences.get('preferences'))?.theme).toBe('light');

    // New item links cleanly to the reused collection.
    const joins = await testDb.itemCollections.toArray();
    expect(joins.some((row) => row.collectionId === existingCol.id)).toBe(true);
    expect((await integrityCheck(testDb)).ok).toBe(true);
  });

  it('rolls back replace atomically when a write fails mid-transaction', async () => {
    const kept = await saveItem(
      { originalUrl: 'https://example.com/safe', title: 'Must Survive' },
      testDb,
    );
    const backup = await exportBackupJson(testDb);
    const spy = vi
      .spyOn(testDb.items, 'bulkAdd')
      .mockRejectedValueOnce(new Error('Simulated write failure'));

    await expect(importBackupJson(backup.json, 'replace', testDb)).rejects.toThrow(
      /Simulated write failure/,
    );
    spy.mockRestore();

    expect(await getItem(kept.itemId, testDb)).toBeDefined();
    expect(await listAllItems(testDb)).toHaveLength(1);
  });

  it('rejects malformed or duplicate-URL replace imports without modifying existing data', async () => {
    const kept = await saveItem(
      { originalUrl: 'https://example.com/keep-intact', title: 'Intact' },
      testDb,
    );
    await expect(importBackupJson('{broken', 'replace', testDb)).rejects.toThrow();
    expect(await getItem(kept.itemId, testDb)).toBeDefined();

    const now = new Date().toISOString();
    const dupBackup = JSON.stringify({
      format: BACKUP_FORMAT,
      version: 2,
      exportedAt: now,
      data: {
        libraries: [
          {
            id: 'library-bookmark',
            name: 'Bookmarks',
            normalisedName: 'bookmarks',
            kind: 'builtin',
            builtinType: 'bookmark',
            visible: true,
            sortOrder: 0,
            createdAt: now,
            updatedAt: now,
          },
        ],
        savedViews: [],
        collections: [],
        tags: [],
        series: [],
        itemTags: [],
        itemCollections: [],
        preferences: null,
        items: [
          {
            id: 'd1',
            originalUrl: 'https://example.com/dup',
            title: 'One',
            sourceKey: 'example.com',
            sourceName: 'Example',
            sourceHostname: 'example.com',
            contentType: 'bookmark',
            libraryId: 'library-bookmark',
            watchStatus: 'want-to-watch',
            isArchived: false,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: 'd2',
            originalUrl: 'https://example.com/dup/',
            title: 'Two',
            sourceKey: 'example.com',
            sourceName: 'Example',
            sourceHostname: 'example.com',
            contentType: 'bookmark',
            libraryId: 'library-bookmark',
            watchStatus: 'want-to-watch',
            isArchived: false,
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    });
    await expect(importBackupJson(dupBackup, 'replace', testDb)).rejects.toThrow(
      /duplicate URLs/,
    );
    expect(await listAllItems(testDb)).toHaveLength(1);
  });

  it('handles a large backup round-trip cleanly (500 items)', async () => {
    const now = Date.now();
    await testDb.items.bulkAdd(
      Array.from({ length: 500 }, (_, i) => ({
        id: `bulk-${i}`,
        originalUrl: `https://example.com/bulk/${i}`,
        normalisedUrl: `https://example.com/bulk/${i}`,
        title: `Bulk Item ${i}`,
        sourceKey: 'example.com',
        sourceName: 'Example',
        sourceHostname: 'example.com',
        contentType: 'video' as const,
        libraryId: 'library-video',
        watchStatus: 'want-to-watch' as const,
        isArchived: false,
        createdAt: now + i,
        updatedAt: now + i,
      })),
    );
    const exported = await exportBackupJson(testDb);
    await testDb.items.clear();
    const report = await importBackupJson(exported.json, 'replace', testDb);
    expect(report.importedItems).toBe(500);
    expect((await integrityCheck(testDb)).ok).toBe(true);
  });
});
