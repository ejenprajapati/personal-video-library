import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import { assignItemToLibrary, refreshItemMetadata, reclassifyItem, saveItem } from './items';
import { createCustomLibrary, ensureDefaultLibrariesAndViews } from './libraries';

let testDb: PersonalLibraryDatabase;
beforeEach(() => {
  testDb = createDatabase(`pvl-classification-${crypto.randomUUID()}`);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('Phase 2.3 content reclassification', () => {
  it('saves low-confidence unknown URLs as bookmarks', async () => {
    const result = await saveItem({
      originalUrl: 'https://example.com/unknown-page',
      title: 'About Example',
      fromPage: false,
      contentTypeHint: 'bookmark',
      classificationConfidence: 'low',
      classificationReasons: ['No reliable media signal'],
    }, testDb);
    expect(result.status).toBe('saved');
    expect(result.item.contentType).toBe('bookmark');
    expect(result.item.classificationConfidence).toBe('low');
  });

  it('reclassification changes type without creating a duplicate', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/uncertain',
      title: 'Uncertain',
      contentTypeHint: 'bookmark',
    }, testDb);
    const reclassified = await reclassifyItem(saved.itemId, 'movie', false, testDb);
    expect(reclassified.contentType).toBe('movie');
    expect(await testDb.items.count()).toBe(1);
  });

  it('preserves an explicit user type through metadata refresh', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/user-choice',
      title: 'Before',
      contentTypeHint: 'bookmark',
      classificationConfidence: 'low',
    }, testDb);
    const selected = await reclassifyItem(saved.itemId, 'movie', false, testDb);
    expect(selected.classificationSource).toBe('user');
    const refreshed = await refreshItemMetadata(saved.itemId, {
      title: 'After',
      contentTypeHint: 'tv-series',
    }, testDb);
    expect(refreshed.contentType).toBe('movie');
    expect(refreshed.classificationSource).toBe('user');
  });

  it('requires confirmation before detaching a series-related item', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/episode',
      title: 'Episode 1',
    }, testDb);
    await testDb.series.add({
      id: 'series-1',
      title: 'Series',
      contentType: 'tv-series',
      createdAt: 1,
      updatedAt: 1,
    });
    await testDb.items.update(saved.itemId, { seriesId: 'series-1', seasonNumber: 1, episodeNumber: 1 });
    await expect(reclassifyItem(saved.itemId, 'bookmark', false, testDb)).rejects.toThrow(/Confirm series detachment/);
    const detached = await reclassifyItem(saved.itemId, 'bookmark', true, testDb);
    expect(detached.seriesId).toBeUndefined();
    expect(detached.seasonNumber).toBeUndefined();
    expect(detached.episodeNumber).toBeUndefined();
  });

  it('preserves an explicit custom library assignment through metadata refresh', async () => {
    await ensureDefaultLibrariesAndViews(testDb);
    const custom = await createCustomLibrary(
      { name: 'Programming Tutorials', builtinType: 'video' },
      testDb,
    );
    const saved = await saveItem(
      {
        originalUrl: 'https://www.youtube.com/watch?v=customlib1',
        title: 'Before',
        contentTypeHint: 'video',
      },
      testDb,
    );
    const moved = await assignItemToLibrary(saved.itemId, custom.id, false, testDb);
    expect(moved.libraryId).toBe(custom.id);
    expect(moved.classificationSource).toBe('user');

    const refreshed = await refreshItemMetadata(
      saved.itemId,
      { title: 'After', contentTypeHint: 'playlist' },
      testDb,
    );
    expect(refreshed.title).toBe('After');
    expect(refreshed.libraryId).toBe(custom.id);
    expect(refreshed.contentType).toBe('video');
    expect(refreshed.classificationSource).toBe('user');
  });
});
