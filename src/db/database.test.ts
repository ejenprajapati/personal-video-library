import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './database';

/** Minimal legacy v1 schema (items + joins) to seed pre-migration data. */
class LegacyDatabase extends Dexie {
  items!: Dexie.Table<Record<string, unknown>, string>;
  itemTags!: Dexie.Table<Record<string, unknown>, [string, string]>;
  itemCollections!: Dexie.Table<Record<string, unknown>, [string, string]>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      items:
        'id, &normalisedUrl, sourceKey, contentType, watchStatus, isArchived, seriesId, createdAt, updatedAt',
      itemTags: '[itemId+tagId], itemId, tagId',
      itemCollections: '[itemId+collectionId], itemId, collectionId',
    });
  }
}

/** Legacy v2 schema (pre-library) for the v2 -> v3 migration test. */
class LegacyV2Database extends Dexie {
  items!: Dexie.Table<Record<string, unknown>, string>;
  itemTags!: Dexie.Table<Record<string, unknown>, [string, string]>;
  itemCollections!: Dexie.Table<Record<string, unknown>, [string, string]>;
  constructor(name: string) {
    super(name);
    this.version(2).stores({
      items:
        'id, &normalisedUrl, sourceKey, contentType, watchStatus, isArchived, seriesId, createdAt, updatedAt',
      itemTags: '[itemId+tagId], itemId, tagId',
      itemCollections: '[itemId+collectionId], itemId, collectionId',
    });
  }
}

const DB_NAME = `pvl-migration-${crypto.randomUUID()}`;

afterEach(async () => {
  const db = createDatabase(DB_NAME);
  db.close();
  await db.delete().catch(() => undefined);
});

describe('schema v1 -> v2 migration (provider normalisedUrl recompute)', () => {
  it('collapses watch/youtu.be duplicates to the earliest item', async () => {
    const legacy = new LegacyDatabase(DB_NAME);
    const base = {
      contentType: 'video',
      watchStatus: 'want-to-watch',
      isArchived: false,
      sourceKey: 'youtube',
      sourceName: 'YouTube',
      sourceHostname: 'youtube.com',
    };
    await legacy.items.add({
      ...base,
      id: 'watch-item',
      originalUrl: 'https://www.youtube.com/watch?v=abc123&si=share',
      normalisedUrl: 'https://youtube.com/watch?si=share&v=abc123',
      title: 'Watch version',
      createdAt: 1000,
      updatedAt: 1000,
    });
    await legacy.items.add({
      ...base,
      id: 'short-link-item',
      originalUrl: 'https://youtu.be/abc123?si=other',
      normalisedUrl: 'https://youtu.be/abc123?si=other',
      title: 'Short link version',
      createdAt: 2000,
      updatedAt: 2000,
    });
    await legacy.itemTags.add({
      itemId: 'short-link-item',
      tagId: 'tag-1',
      origin: 'manual',
      createdAt: 2000,
    });
    legacy.close();

    const db = createDatabase(DB_NAME);
    const items = await db.items.toArray();
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe('watch-item');
    expect(items[0]?.normalisedUrl).toBe('https://youtube.com/watch?v=abc123');
    // The dropped duplicate's join rows are removed with it.
    expect(await db.itemTags.count()).toBe(0);
    db.close();
  });

  it('migrates v2 items to primary libraryIds and seeds defaults (v3)', async () => {
    const legacy = new LegacyV2Database(DB_NAME);
    const base = {
      watchStatus: 'want-to-watch',
      isArchived: false,
      sourceKey: 'example.com',
      sourceName: 'Example',
      sourceHostname: 'example.com',
    };
    await legacy.items.bulkAdd([
      { ...base, id: 'v-item', originalUrl: 'https://example.com/v', normalisedUrl: 'https://example.com/v', title: 'Video', contentType: 'video', createdAt: 1, updatedAt: 1 },
      { ...base, id: 'm-item', originalUrl: 'https://example.com/m', normalisedUrl: 'https://example.com/m', title: 'Movie', contentType: 'movie', createdAt: 2, updatedAt: 2 },
      { ...base, id: 'o-item', originalUrl: 'https://example.com/o', normalisedUrl: 'https://example.com/o', title: 'Other', contentType: 'other', createdAt: 3, updatedAt: 3 },
      { ...base, id: 'n-item', originalUrl: 'https://example.com/n', normalisedUrl: 'https://example.com/n', title: 'Missing', createdAt: 4, updatedAt: 4 },
    ]);
    await legacy.itemTags.add({ itemId: 'v-item', tagId: 'tag-1', origin: 'manual', createdAt: 1 });
    legacy.close();

    const db = createDatabase(DB_NAME);
    const byId = new Map((await db.items.toArray()).map((item) => [item.id, item]));
    expect(byId.get('v-item')?.libraryId).toBe('library-video');
    expect(byId.get('m-item')?.libraryId).toBe('library-movie');
    expect(byId.get('o-item')?.libraryId).toBe('library-bookmark');
    expect(byId.get('o-item')?.contentType).toBe('bookmark');
    expect(byId.get('n-item')?.libraryId).toBe('library-bookmark');
    // Relationships and counts preserved.
    expect(await db.items.count()).toBe(4);
    expect(await db.itemTags.count()).toBe(1);
    // Built-in libraries and system views seeded by the migration.
    expect(await db.libraries.count()).toBe(7);
    expect(await db.libraries.get('library-video')).toMatchObject({ kind: 'builtin', builtinType: 'video' });
    expect(await db.libraries.get('library-uncategorized')).toMatchObject({ visible: false });
    expect(await db.savedViews.count()).toBe(5);
    db.close();
  });
});
