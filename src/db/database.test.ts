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
});
