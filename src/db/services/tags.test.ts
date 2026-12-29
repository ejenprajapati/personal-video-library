import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import { saveItem, getItem } from './items';
import {
  assignTagByName,
  deleteTag,
  getOrCreateTag,
  listTagsWithCounts,
  removeTagFromItem,
  renameTag,
  tagsForItem,
} from './tags';

let testDb: PersonalLibraryDatabase;
beforeEach(() => {
  testDb = createDatabase(`pvl-test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

async function seedItem() {
  return saveItem({ originalUrl: 'https://example.com/a', title: 'A' }, testDb);
}

describe('tags', () => {
  it('get-or-create is case-insensitive and keeps first display casing', async () => {
    const first = await getOrCreateTag('Python', testDb);
    const second = await getOrCreateTag('  python ', testDb);
    expect(second.id).toBe(first.id);
    expect(second.name).toBe('Python');
    expect(await listTagsWithCounts(testDb)).toHaveLength(1);
  });

  it('assigns manual and suggested origins; manual upgrades suggested', async () => {
    const item = await seedItem();
    await assignTagByName(item.itemId, 'Tutorial', 'suggested', testDb);
    let rows = await testDb.itemTags.toArray();
    expect(rows[0]?.origin).toBe('suggested');

    await assignTagByName(item.itemId, 'tutorial', 'manual', testDb);
    rows = await testDb.itemTags.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.origin).toBe('manual');
    expect((await tagsForItem(item.itemId, testDb)).map((t) => t.name)).toEqual([
      'Tutorial',
    ]);
  });

  it('removing and deleting tags never deletes items', async () => {
    const item = await seedItem();
    const tag = await assignTagByName(item.itemId, 'KeepMeItem', 'manual', testDb);
    await removeTagFromItem(item.itemId, tag.id, testDb);
    expect(await tagsForItem(item.itemId, testDb)).toHaveLength(0);
    expect(await getItem(item.itemId, testDb)).toBeDefined();

    await assignTagByName(item.itemId, 'Again', 'manual', testDb);
    const [again] = await listTagsWithCounts(testDb);
    await deleteTag(again!.id, testDb);
    expect(await testDb.itemTags.count()).toBe(0);
    expect(await getItem(item.itemId, testDb)).toBeDefined();
  });

  it('rename rejects collisions with a different tag', async () => {
    const python = await getOrCreateTag('Python', testDb);
    const coding = await getOrCreateTag('Coding', testDb);
    await expect(renameTag(coding.id, 'python', testDb)).rejects.toThrow(/already exists/);
    const renamed = await renameTag(python.id, 'Python 3', testDb);
    expect(renamed.normalisedName).toBe('python 3');
  });
});
