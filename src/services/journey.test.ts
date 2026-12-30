import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../db/database';
import { integrityCheck } from '../db/services/integrity';
import {
  assignItemToLibrary,
  getItem,
  saveItem,
  setWatchStatus,
} from '../db/services/items';
import {
  createCustomLibrary,
  ensureDefaultLibrariesAndViews,
} from '../db/services/libraries';
import { createCollection, setItemCollection } from '../db/services/collections';
import { assignTagByName, removeTagFromItem, tagsForItem } from '../db/services/tags';
import { attachItemToSeries, createSeries } from '../db/services/series';
import { createSavedView } from '../db/services/savedViews';
import { suggestTags } from './tags/suggestTags';
import {
  buildLibrarySearchIndex,
  executeLibrarySearch,
  searchDocumentIds,
  toSearchDocument,
} from './search/librarySearch';
import type { SearchItemContext } from './search/types';
import { exportBackupJson, importBackupJson } from './backup/backupService';
import { exportLibraryCsv } from './backup/csv';
import { formatDatabaseOpenError } from '../utils/dbError';

let testDb: PersonalLibraryDatabase;

beforeEach(async () => {
  testDb = createDatabase(`pvl-journey-${crypto.randomUUID()}`);
  await ensureDefaultLibrariesAndViews(testDb);
});

afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('Phase 5 end-to-end journey & hardening', () => {
  it('completes the full 15-step save -> organize -> dedupe -> search -> backup -> restore -> CSV journey', async () => {
    // 1-3. Save a YouTube video with extracted metadata hints.
    const first = await saveItem(
      {
        originalUrl: 'https://www.youtube.com/watch?v=journey1234&utm_source=share',
        title: 'Complete Python Django REST API Tutorial',
        description: 'Full backend guide',
        creator: 'Code Channel',
        durationSeconds: 3600,
        contentTypeHint: 'video',
        fromPage: true,
      },
      testDb,
    );
    expect(first.status).toBe('saved');
    // 4. Verify source grouping.
    expect(first.item.sourceKey).toBe('youtube');
    expect(first.item.sourceName).toBe('YouTube');
    expect(first.item.libraryId).toBe('library-video');

    // 5. Verify local tag suggestions.
    const suggestions = suggestTags({
      title: first.item.title,
      description: first.item.description,
      creator: first.item.creator,
      sourceName: first.item.sourceName,
      contentType: first.item.contentType,
    });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions).toContain('Python');

    // 6. Edit tags (accept suggested, add manual, remove one).
    const pyTag = await assignTagByName(first.itemId, 'Python', 'suggested', testDb);
    await assignTagByName(first.itemId, 'Backend', 'manual', testDb);
    const tempTag = await assignTagByName(first.itemId, 'Temporary', 'manual', testDb);
    await removeTagFromItem(first.itemId, tempTag.id, testDb);
    expect((await tagsForItem(first.itemId, testDb)).map((t) => t.name).sort()).toEqual([
      'Backend',
      'Python',
    ]);

    // 7-8. Save the same YouTube video via youtu.be -> duplicate detected, tags preserved.
    const dup = await saveItem(
      {
        originalUrl: 'https://youtu.be/journey1234?t=45',
        title: 'Different Title Should Not Overwrite',
      },
      testDb,
    );
    expect(dup.status).toBe('duplicate');
    expect(dup.itemId).toBe(first.itemId);
    expect((await getItem(first.itemId, testDb))?.title).toBe(
      'Complete Python Django REST API Tutorial',
    );
    expect(await testDb.items.count()).toBe(1);

    // 9-10. Create custom library, collection, series, saved view, and assign.
    const customLib = await createCustomLibrary(
      { name: 'Programming Courses', builtinType: 'video' },
      testDb,
    );
    await assignItemToLibrary(first.itemId, customLib.id, false, testDb);
    const collection = await createCollection('Career Growth', testDb);
    await setItemCollection(first.itemId, collection.id, true, testDb);
    const series = await createSeries({ title: 'API Bootcamp', contentType: 'tv-series' }, testDb);
    const ep = await saveItem(
      { originalUrl: 'https://example.com/bootcamp-ep1', title: 'Episode 1' },
      testDb,
    );
    await attachItemToSeries(ep.itemId, series.id, { seasonNumber: 1, episodeNumber: 1 }, testDb);
    await createSavedView(
      { name: 'Career Python', filters: { collectionId: collection.id, tagId: pyTag.id } },
      testDb,
    );

    // 11. Search across title, tags, collection, and custom library name.
    const ctx: SearchItemContext = {
      item: (await getItem(first.itemId, testDb))!,
      tagNames: ['Python', 'Backend'],
      tagIds: [pyTag.id],
      collectionNames: ['Career Growth'],
      collectionIds: [collection.id],
      library: customLib,
    };
    const index = buildLibrarySearchIndex([toSearchDocument(ctx)]);
    expect(searchDocumentIds(index, 'Programming Courses')).toEqual([first.itemId]);
    expect(
      executeLibrarySearch(
        [ctx],
        [toSearchDocument(ctx)],
        'backend',
        { libraryId: customLib.id },
        'recently-added',
      ).map((item) => item.id),
    ).toEqual([first.itemId]);

    // 12. Change watch status.
    await setWatchStatus(first.itemId, 'completed', testDb);
    expect((await getItem(first.itemId, testDb))?.watchStatus).toBe('completed');

    // 13-14. Export JSON, clear DB, restore JSON, verify integrity & equality.
    const exported = await exportBackupJson(testDb);
    await Promise.all(testDb.tables.map((t) => t.clear()));
    expect(await testDb.items.count()).toBe(0);

    const restored = await importBackupJson(exported.json, 'replace', testDb);
    expect(restored.importedItems).toBe(2);
    expect((await getItem(first.itemId, testDb))?.watchStatus).toBe('completed');
    expect((await getItem(first.itemId, testDb))?.libraryId).toBe(customLib.id);
    expect((await tagsForItem(first.itemId, testDb)).map((t) => t.name).sort()).toEqual([
      'Backend',
      'Python',
    ]);
    expect((await integrityCheck(testDb)).ok).toBe(true);

    // 15. Export CSV and verify content.
    const csv = await exportLibraryCsv(testDb);
    expect(csv.startsWith('\uFEFFid,title,url,')).toBe(true);
    expect(csv).toContain('Programming Courses');
    expect(csv).toContain('Backend; Python');
    expect(csv).toContain('Career Growth');
    expect(csv).toContain('completed');
    expect(csv).toContain('API Bootcamp,1,1');
  });

  it('formats database downgrade VersionError safely without crashing', () => {
    const versionErr = new Error('Version mismatch');
    versionErr.name = 'VersionError';
    expect(formatDatabaseOpenError(versionErr)).toMatch(/older than your saved database/i);
    expect(formatDatabaseOpenError(new Error('Other'))).toMatch(/Could not open your local library/i);
  });
});
