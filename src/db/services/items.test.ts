import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import {
  deleteItem,
  deleteItems,
  getItem,
  setWatchStatus,
  itemsBySource,
  listAllItems,
  recentItems,
  refreshItemMetadata,
  saveItem,
  saveManualUrl,
  updateItem,
} from './items';
import { getPreferences, queryPreferences, updatePreferences } from './preferences';

let testDb: PersonalLibraryDatabase;

beforeEach(() => {
  testDb = createDatabase(`pvl-test-${crypto.randomUUID()}`);
});

afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('saveItem', () => {
  it('saves extracted page metadata with source derivation and defaults', async () => {
    const result = await saveItem(
      {
        originalUrl: 'https://www.youtube.com/watch?v=abc123',
        title: 'A Video',
        description: 'Desc',
        thumbnailUrl: 'https://img.example.com/t.jpg',
        creator: 'Channel',
        durationSeconds: 3720,
        contentTypeHint: 'video',
        fromPage: true,
      },
      testDb,
    );
    expect(result.status).toBe('saved');
    const item = await getItem(result.itemId, testDb);
    expect(item).toMatchObject({
      title: 'A Video',
      sourceKey: 'youtube',
      sourceName: 'YouTube',
      contentType: 'video',
      watchStatus: 'want-to-watch',
      isArchived: false,
      normalisedUrl: 'https://youtube.com/watch?v=abc123',
    });
    expect(item?.createdAt).toBeGreaterThan(0);
  });

  it('saves a manual URL with no extraction at all, using fallback title', async () => {
    const result = await saveManualUrl(
      { url: 'https://www.kisskh.me/drama/some-great-show' },
      testDb,
    );
    expect(result.status).toBe('saved');
    const item = await getItem(result.itemId, testDb);
    expect(item?.title).toBe('Some great show');
    expect(item?.sourceKey).toBe('kisskh.me');
    expect(item?.thumbnailUrl).toBeUndefined();
  });

  it('persists a derived YouTube thumbnail for manual saves with no extraction', async () => {
    const result = await saveManualUrl(
      { url: 'https://youtu.be/abc123_-X?si=share' },
      testDb,
    );
    expect(result.status).toBe('saved');
    const item = await getItem(result.itemId, testDb);
    expect(item?.thumbnailUrl).toBe('https://i.ytimg.com/vi/abc123_-X/hqdefault.jpg');
  });

  it('rejects invalid and unsupported-scheme URLs', async () => {
    await expect(saveManualUrl({ url: 'javascript:alert(1)' }, testDb)).rejects.toThrow();
    await expect(saveManualUrl({ url: 'not a url' }, testDb)).rejects.toThrow();
    await expect(saveManualUrl({ url: 'chrome://settings' }, testDb)).rejects.toThrow();
    expect(await listAllItems(testDb)).toHaveLength(0);
  });

  it('detects duplicates through generic normalisation (tracking params)', async () => {
    const first = await saveItem(
      { originalUrl: 'https://example.com/watch?episode=1&utm_source=share', title: 'Ep 1' },
      testDb,
    );
    const second = await saveItem(
      { originalUrl: 'https://example.com/watch?episode=1&fbclid=xyz', title: 'Ep 1 copy' },
      testDb,
    );
    expect(first.status).toBe('saved');
    expect(second.status).toBe('duplicate');
    expect(second.itemId).toBe(first.itemId);
    expect(await listAllItems(testDb)).toHaveLength(1);
    // Existing metadata is not overwritten by the duplicate attempt.
    expect((await getItem(first.itemId, testDb))?.title).toBe('Ep 1');
  });

  it('keeps distinct meaningful parameters as distinct items', async () => {
    await saveItem({ originalUrl: 'https://example.com/play?episode=1', title: 'One' }, testDb);
    const other = await saveItem(
      { originalUrl: 'https://example.com/play?episode=2', title: 'Two' },
      testDb,
    );
    expect(other.status).toBe('saved');
    expect(await listAllItems(testDb)).toHaveLength(2);
  });
});

describe('retrieval, update, delete', () => {
  it('lists recent items and items by source', async () => {
    await saveItem({ originalUrl: 'https://youtube.com/watch?v=1', title: 'YT' }, testDb);
    await saveItem({ originalUrl: 'https://vimeo.com/2', title: 'VM', fromPage: true }, testDb);
    expect((await recentItems(5, testDb)).map((i) => i.title)).toEqual(['VM', 'YT']);
    expect((await itemsBySource('youtube', testDb)).map((i) => i.title)).toEqual(['YT']);
  });

  it('updates editable fields, drops unsafe thumbnails, bumps updatedAt', async () => {
    const saved = await saveItem(
      { originalUrl: 'https://example.com/a', title: 'Before' },
      testDb,
    );
    const updated = await updateItem(
      saved.itemId,
      { title: 'After', thumbnailUrl: 'javascript:alert(1)', contentType: 'movie' },
      testDb,
    );
    expect(updated.title).toBe('After');
    expect(updated.thumbnailUrl).toBeUndefined();
    expect(updated.contentType).toBe('movie');
    expect(updated.updatedAt).toBeGreaterThanOrEqual(saved.item.createdAt);
  });

  it('delete removes the item and its join rows only', async () => {
    const saved = await saveItem(
      { originalUrl: 'https://example.com/a', title: 'Gone soon' },
      testDb,
    );
    await testDb.tags.add({
      id: 'tag-1',
      name: 'demo',
      normalisedName: 'demo',
      createdAt: Date.now(),
    });
    await testDb.itemTags.add({
      itemId: saved.itemId,
      tagId: 'tag-1',
      origin: 'manual',
      createdAt: Date.now(),
    });
    await testDb.itemCollections.add({
      itemId: saved.itemId,
      collectionId: 'missing-collection',
      createdAt: Date.now(),
    });

    expect(await deleteItem(saved.itemId, testDb)).toBe(true);
    expect(await getItem(saved.itemId, testDb)).toBeUndefined();
    expect(await testDb.itemTags.count()).toBe(0);
    expect(await testDb.itemCollections.count()).toBe(0);
    expect(await testDb.tags.count()).toBe(1);
  });
});

describe('refreshItemMetadata (explicit duplicate refresh)', () => {
  it('updates extraction fields only and preserves user-owned data', async () => {
    const saved = await saveItem(
      {
        originalUrl: 'https://example.com/watch?v=1',
        title: 'Scraped Title',
        description: 'Old description',
        notes: 'my personal note',
        watchStatus: 'watching',
        fromPage: true,
      },
      testDb,
    );
    const refreshed = await refreshItemMetadata(
      saved.itemId,
      {
        title: 'Better Scraped Title',
        thumbnailUrl: 'https://img.example.com/new.jpg',
        creator: 'New Creator',
        durationSeconds: 61,
        contentTypeHint: 'movie',
      },
      testDb,
    );
    expect(refreshed.title).toBe('Better Scraped Title');
    expect(refreshed.thumbnailUrl).toBe('https://img.example.com/new.jpg');
    expect(refreshed.creator).toBe('New Creator');
    expect(refreshed.durationSeconds).toBe(61);
    expect(refreshed.contentType).toBe('movie');
    // User-owned data preserved:
    expect(refreshed.notes).toBe('my personal note');
    expect(refreshed.watchStatus).toBe('watching');
    expect(refreshed.originalUrl).toBe('https://example.com/watch?v=1');
    expect(refreshed.description).toBe('Old description');
  });
});

describe('deleteItems (bulk)', () => {
  it('deletes multiple items + joins atomically, spares unrelated data', async () => {
    const one = await saveItem({ originalUrl: 'https://example.com/1', title: 'One' }, testDb);
    const two = await saveItem({ originalUrl: 'https://example.com/2', title: 'Two' }, testDb);
    const three = await saveItem({ originalUrl: 'https://example.com/3', title: 'Three' }, testDb);
    await testDb.tags.add({ id: 'tag-x', name: 'x', normalisedName: 'x', createdAt: 1 });
    await testDb.collections.add({
      id: 'coll-x',
      name: 'Keep',
      normalisedName: 'keep',
      createdAt: 1,
      updatedAt: 1,
    });
    await testDb.itemTags.add({ itemId: one.itemId, tagId: 'tag-x', origin: 'manual', createdAt: 1 });
    await testDb.itemTags.add({ itemId: three.itemId, tagId: 'tag-x', origin: 'manual', createdAt: 1 });
    await testDb.itemCollections.add({ itemId: two.itemId, collectionId: 'coll-x', createdAt: 1 });

    const deleted = await deleteItems([one.itemId, two.itemId, one.itemId, 'missing'], testDb);
    expect(deleted).toBe(2);
    expect((await listAllItems(testDb)).map((i) => i.title)).toEqual(['Three']);
    // No orphaned join rows for deleted items; survivor's links intact.
    expect(await testDb.itemTags.where('itemId').equals(one.itemId).count()).toBe(0);
    expect(await testDb.itemCollections.where('itemId').equals(two.itemId).count()).toBe(0);
    expect(await testDb.itemTags.where('itemId').equals(three.itemId).count()).toBe(1);
    // The collection itself is not deleted with its items.
    expect(await testDb.collections.count()).toBe(1);
  });
});

describe('watch status', () => {
  it('persists status changes and bumps updatedAt', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/status',
      title: 'Status Test',
    }, testDb);
    const updated = await setWatchStatus(saved.itemId, 'completed', testDb);
    expect(updated.watchStatus).toBe('completed');
    expect(updated.updatedAt).toBeGreaterThanOrEqual(saved.item.createdAt);
  });
});

describe('thumbnail refresh', () => {
  it('uses a better valid thumbnail but preserves the existing one when extraction fails', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/refresh-thumb',
      title: 'Thumb',
      thumbnailUrl: 'https://img.example.com/old.jpg',
    }, testDb);
    const improved = await refreshItemMetadata(saved.itemId, {
      thumbnailUrl: 'https://img.example.com/new.jpg',
    }, testDb);
    expect(improved.thumbnailUrl).toBe('https://img.example.com/new.jpg');

    const failed = await refreshItemMetadata(saved.itemId, {
      thumbnailUrl: 'javascript:alert(1)',
    }, testDb);
    expect(failed.thumbnailUrl).toBe('https://img.example.com/new.jpg');
  });
});

describe('preferences', () => {
  it('get-or-create returns defaults once, even concurrently', async () => {
    const [a, b] = await Promise.all([getPreferences(testDb), getPreferences(testDb)]);
    expect(a).toMatchObject({ id: 'preferences', viewMode: 'grid', defaultSort: 'created-desc' });
    expect(b.id).toBe(a.id);
    expect(await testDb.preferences.count()).toBe(1);
  });

  it('updates preferences', async () => {
    const updated = await updatePreferences({ viewMode: 'list' }, testDb);
    expect(updated.viewMode).toBe('list');
    expect((await getPreferences(testDb)).viewMode).toBe('list');
  });

  it('persists the theme preference through the read-only query', async () => {
    expect((await queryPreferences(testDb)).theme).toBeUndefined();
    await updatePreferences({ theme: 'dark' }, testDb);
    expect((await queryPreferences(testDb)).theme).toBe('dark');
    await updatePreferences({ theme: 'light' }, testDb);
    expect((await getPreferences(testDb)).theme).toBe('light');
  });
});
