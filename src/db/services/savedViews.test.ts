import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import { saveItem } from './items';
import { createCollection, deleteCollection } from './collections';
import { assignTagByName, deleteTag } from './tags';
import {
  createSavedView,
  deleteSavedView,
  ensureDefaultSavedViews,
  getSavedView,
  listSavedViews,
  renameSavedView,
  updateSavedViewFilters,
} from './savedViews';

let testDb: PersonalLibraryDatabase;
beforeEach(async () => {
  testDb = createDatabase(`pvl-views-${crypto.randomUUID()}`);
  await ensureDefaultSavedViews(testDb);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('saved views', () => {
  it('seeds system views idempotently', async () => {
    await ensureDefaultSavedViews(testDb);
    const views = await listSavedViews(testDb, true);
    expect(views).toHaveLength(5);
    expect(views.map((v) => v.builtinKey)).toContain('want-to-watch');
  });

  it('creates, renames and updates filters with validation', async () => {
    const view = await createSavedView(
      { name: 'Unwatched Movies', filters: { contentType: 'movie', watchStatus: 'want-to-watch' } },
      testDb,
    );
    expect(view.kind).toBe('custom');
    await expect(
      createSavedView({ name: 'unwatched movies', filters: {} }, testDb),
    ).rejects.toThrow(/already exists/);
    const renamed = await renameSavedView(view.id, 'To Watch Films', testDb);
    expect(renamed.name).toBe('To Watch Films');
    const updated = await updateSavedViewFilters(view.id, { archived: true }, testDb);
    expect(updated.filters.archived).toBe(true);
    await expect(
      updateSavedViewFilters(view.id, { watchStatus: 'nope' as never }, testDb),
    ).rejects.toThrow(/valid watch status/);
  });

  it('deleting a custom view removes only the definition; system views hide', async () => {
    const item = await saveItem({ originalUrl: 'https://example.com/view-item', title: 'Kept' }, testDb);
    const view = await createSavedView({ name: 'Temporary', filters: {} }, testDb);
    expect(await deleteSavedView(view.id, testDb)).toEqual({ mode: 'deleted' });
    expect(await getSavedView(view.id, testDb)).toBeUndefined();
    expect(await testDb.items.get(item.itemId)).toBeDefined();

    expect(await deleteSavedView('view-watching', testDb)).toEqual({ mode: 'hidden' });
    const hidden = await getSavedView('view-watching', testDb);
    expect(hidden?.visible).toBe(false);
    expect((await listSavedViews(testDb)).some((v) => v.id === 'view-watching')).toBe(false);
  });

  it('collection/tag deletion strips stale view filters transactionally', async () => {
    const collection = await createCollection('View Source Coll', testDb);
    const item = await saveItem({ originalUrl: 'https://example.com/view-stale', title: 'Stale Ref' }, testDb);
    const tag = await assignTagByName(item.itemId, 'ViewTag', 'manual', testDb);
    const view = await createSavedView(
      { name: 'Stale Refs', filters: { collectionId: collection.id, tagId: tag.id } },
      testDb,
    );
    await deleteCollection(collection.id, testDb);
    await deleteTag(tag.id, testDb);
    const after = await getSavedView(view.id, testDb);
    expect(after?.filters.collectionId).toBeUndefined();
    expect(after?.filters.tagId).toBeUndefined();
    // Items themselves survive collection/tag deletion.
    expect(await testDb.items.get(item.itemId)).toBeDefined();
  });
});
