import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import { saveItem, getItem } from './items';
import {
  createCollection,
  deleteCollection,
  itemsInCollection,
  listCollectionsWithCounts,
  renameCollection,
  setItemCollection,
} from './collections';

let testDb: PersonalLibraryDatabase;
beforeEach(() => {
  testDb = createDatabase(`pvl-test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('collections', () => {
  it('creates with normalised unique names and rejects case-insensitive duplicates', async () => {
    const created = await createCollection('  Romance   Anime ', testDb);
    expect(created.name).toBe('Romance Anime');
    expect(created.normalisedName).toBe('romance anime');
    await expect(createCollection('romance anime', testDb)).rejects.toThrow(/already exists/);
    await expect(createCollection('   ', testDb)).rejects.toThrow(/required/);
  });

  it('renames, rejecting collisions with other collections', async () => {
    const a = await createCollection('Action', testDb);
    const b = await createCollection('Comedy', testDb);
    const renamed = await renameCollection(b.id, 'Docs', testDb);
    expect(renamed.normalisedName).toBe('docs');
    await expect(renameCollection(a.id, 'docs', testDb)).rejects.toThrow(/already exists/);
  });

  it('membership toggles count and items survive collection deletion', async () => {
    const item = await saveItem(
      { originalUrl: 'https://example.com/a', title: 'A' },
      testDb,
    );
    const collection = await createCollection('Favourites', testDb);
    await setItemCollection(item.itemId, collection.id, true, testDb);
    expect((await listCollectionsWithCounts(testDb))[0]?.itemCount).toBe(1);
    expect((await itemsInCollection(collection.id, testDb)).map((i) => i.id)).toEqual([
      item.itemId,
    ]);

    await deleteCollection(collection.id, testDb);
    expect(await getItem(item.itemId, testDb)).toBeDefined();
    expect(await testDb.itemCollections.count()).toBe(0);
    expect(await listCollectionsWithCounts(testDb)).toHaveLength(0);
  });

  it('supports multiple collections per item and moving by toggle', async () => {
    const item = await saveItem(
      { originalUrl: 'https://example.com/a', title: 'A' },
      testDb,
    );
    const one = await createCollection('One', testDb);
    const two = await createCollection('Two', testDb);
    await setItemCollection(item.itemId, one.id, true, testDb);
    await setItemCollection(item.itemId, two.id, true, testDb);
    await setItemCollection(item.itemId, one.id, false, testDb);
    expect((await itemsInCollection(two.id, testDb)).map((i) => i.id)).toEqual([
      item.itemId,
    ]);
    expect(await itemsInCollection(one.id, testDb)).toHaveLength(0);
  });
});
