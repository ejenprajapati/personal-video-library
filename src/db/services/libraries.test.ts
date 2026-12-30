import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import { UNCATEGORIZED_LIBRARY_ID } from '../defaultLibraries';
import { assignItemToLibrary, getItem, saveItem } from './items';
import {
  createCustomLibrary,
  deleteCustomLibrary,
  ensureDefaultLibrariesAndViews,
  getLibrary,
  listLibraries,
  listLibrariesWithCounts,
  renameLibrary,
  reorderLibraries,
  setLibraryVisible,
  updateCustomLibrary,
} from './libraries';
import { createSavedView, getSavedView } from './savedViews';

let testDb: PersonalLibraryDatabase;
beforeEach(async () => {
  testDb = createDatabase(`pvl-libraries-${crypto.randomUUID()}`);
  await ensureDefaultLibrariesAndViews(testDb);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('libraries', () => {
  it('ensure is idempotent and seeds built-ins + system views', async () => {
    await ensureDefaultLibrariesAndViews(testDb);
    expect(await testDb.libraries.count()).toBe(7);
    expect(await testDb.savedViews.count()).toBe(5);
    expect((await listLibraries(testDb)).map((l) => l.id)).toContain('library-video');
  });

  it('creates custom libraries with case-insensitive unique names', async () => {
    const created = await createCustomLibrary(
      { name: 'Courses', builtinType: 'video' },
      testDb,
    );
    expect(created.kind).toBe('custom');
    await expect(
      createCustomLibrary({ name: 'courses', builtinType: 'movie' }, testDb),
    ).rejects.toThrow(/already exists/);
    await expect(
      createCustomLibrary({ name: 'Bad', builtinType: 'other' as never }, testDb),
    ).rejects.toThrow(/valid/);
  });

  it('renaming a built-in preserves its stable ID and item assignments', async () => {
    const item = await saveItem(
      { originalUrl: 'https://example.com/renamed-lib', title: 'Clip', contentTypeHint: 'video' },
      testDb,
    );
    const renamed = await renameLibrary('library-video', 'Clips', testDb);
    expect(renamed.id).toBe('library-video');
    expect((await getItem(item.itemId, testDb))?.libraryId).toBe('library-video');
  });

  it('hiding a built-in keeps items and classification intact; Uncategorized cannot be hidden', async () => {
    const item = await saveItem(
      { originalUrl: 'https://example.com/hidden-lib', title: 'Hidden', contentTypeHint: 'movie' },
      testDb,
    );
    await setLibraryVisible('library-movie', false, testDb);
    expect((await listLibraries(testDb)).some((l) => l.id === 'library-movie')).toBe(false);
    expect((await listLibraries(testDb, true)).some((l) => l.id === 'library-movie')).toBe(true);
    expect((await getItem(item.itemId, testDb))?.libraryId).toBe('library-movie');
    await expect(setLibraryVisible(UNCATEGORIZED_LIBRARY_ID, false, testDb)).rejects.toThrow(
      /cannot be hidden/,
    );
    await setLibraryVisible('library-movie', true, testDb);
    expect((await listLibraries(testDb)).some((l) => l.id === 'library-movie')).toBe(true);
  });

  it('deleting a custom library moves items to the chosen destination and never deletes items', async () => {
    const custom = await createCustomLibrary({ name: 'Courses', builtinType: 'video' }, testDb);
    const item = await saveItem(
      { originalUrl: 'https://example.com/course-1', title: 'Course One' },
      testDb,
    );
    await assignItemToLibrary(item.itemId, custom.id, false, testDb);

    await expect(deleteCustomLibrary(custom.id, '', testDb)).rejects.toThrow(/destination/);
    const moved = await deleteCustomLibrary(custom.id, UNCATEGORIZED_LIBRARY_ID, testDb);
    expect(moved).toBe(1);
    expect(await getLibrary(custom.id, testDb)).toBeUndefined();
    const after = await getItem(item.itemId, testDb);
    expect(after).toBeDefined();
    expect(after?.libraryId).toBe(UNCATEGORIZED_LIBRARY_ID);
    expect(after?.contentType).toBe('bookmark');
  });

  it('counts reflect primary library assignments', async () => {
    await saveItem({ originalUrl: 'https://example.com/c1', title: 'C1', contentTypeHint: 'movie' }, testDb);
    await saveItem({ originalUrl: 'https://example.com/c2', title: 'C2', contentTypeHint: 'movie' }, testDb);
    const counts = await listLibrariesWithCounts(testDb);
    expect(counts.find((l) => l.id === 'library-movie')?.itemCount).toBe(2);
  });

  it('updates custom library details and blocks series-incompatible base changes', async () => {
    const custom = await createCustomLibrary(
      { name: 'Shows', builtinType: 'tv-series', description: 'Old desc' },
      testDb,
    );
    const updated = await updateCustomLibrary(
      custom.id,
      { name: 'Drama Shows', description: 'Updated desc', builtinType: 'anime' },
      testDb,
    );
    expect(updated.name).toBe('Drama Shows');
    expect(updated.description).toBe('Updated desc');
    expect(updated.builtinType).toBe('anime');

    await expect(
      updateCustomLibrary('library-video', { name: 'Nope' }, testDb),
    ).rejects.toThrow(/Built-in libraries/);

    await testDb.series.add({
      id: 'series-guard-1',
      title: 'My Series',
      contentType: 'anime',
      createdAt: 1,
      updatedAt: 1,
    });
    const item = await saveItem({ originalUrl: 'https://example.com/sg-1', title: 'Ep 1' }, testDb);
    await assignItemToLibrary(item.itemId, custom.id, false, testDb);
    await testDb.items.update(item.itemId, {
      seriesId: 'series-guard-1',
      seasonNumber: 1,
      episodeNumber: 1,
    });

    await expect(
      updateCustomLibrary(custom.id, { builtinType: 'video' }, testDb),
    ).rejects.toThrow(/series items/);
  });

  it('reorders libraries deterministically and strips stale saved-view libraryId on delete', async () => {
    const custom = await createCustomLibrary({ name: 'Temp Lib', builtinType: 'video' }, testDb);
    const view = await createSavedView(
      { name: 'Temp View', filters: { libraryId: custom.id } },
      testDb,
    );
    await reorderLibraries([custom.id, 'library-movie', 'library-video'], testDb);
    const ordered = await listLibraries(testDb, true);
    expect(ordered.slice(0, 3).map((l) => l.id)).toEqual([
      custom.id,
      'library-movie',
      'library-video',
    ]);

    await deleteCustomLibrary(custom.id, UNCATEGORIZED_LIBRARY_ID, testDb);
    const viewAfter = await getSavedView(view.id, testDb);
    expect(viewAfter?.filters.libraryId).toBeUndefined();
  });
});

describe('assignItemToLibrary', () => {
  it('moves the primary library and marks an explicit user choice', async () => {
    const custom = await createCustomLibrary({ name: 'Anime Dubs', builtinType: 'anime' }, testDb);
    const item = await saveItem({ originalUrl: 'https://example.com/ep', title: 'Ep' }, testDb);
    const moved = await assignItemToLibrary(item.itemId, custom.id, false, testDb);
    expect(moved.libraryId).toBe(custom.id);
    expect(moved.contentType).toBe('anime');
    expect(moved.classificationSource).toBe('user');
    expect(await testDb.items.count()).toBe(1);
  });

  it('requires confirmation to detach from a series into an incompatible library', async () => {
    await testDb.series.add({
      id: 'series-lib-1',
      title: 'Show',
      contentType: 'tv-series',
      createdAt: 1,
      updatedAt: 1,
    });
    const item = await saveItem({ originalUrl: 'https://example.com/series-ep', title: 'Ep 1' }, testDb);
    await testDb.items.update(item.itemId, { seriesId: 'series-lib-1', seasonNumber: 1, episodeNumber: 1 });
    await expect(
      assignItemToLibrary(item.itemId, 'library-bookmark', false, testDb),
    ).rejects.toThrow(/Confirm series detachment/);
    const detached = await assignItemToLibrary(item.itemId, 'library-bookmark', true, testDb);
    expect(detached.seriesId).toBeUndefined();
    expect(detached.libraryId).toBe('library-bookmark');
  });
});
