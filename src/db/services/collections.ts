import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import type { Collection, SavedItem } from '../../types/entities';
import { createId } from '../../utils/id';
import { cleanText, normaliseNameKey } from '../../utils/text';

/**
 * User collections (DATABASE_SCHEMA §4.2/§4.7, SPEC FR-14/15).
 * Deleting a collection removes only membership rows — items survive.
 * Names are unique case-insensitively via the &normalisedName index.
 */

export interface CollectionWithCount extends Collection {
  itemCount: number;
}

function friendlyError(error: unknown): Error {
  if (error instanceof Error && error.name === 'ConstraintError') {
    return new Error('A collection with that name already exists.');
  }
  return error instanceof Error ? error : new Error('Collection operation failed.');
}

export async function createCollection(
  name: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Collection> {
  const display = cleanText(name);
  if (!display) throw new Error('Collection name is required.');
  const collection: Collection = {
    id: createId(),
    name: display,
    normalisedName: normaliseNameKey(display),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  try {
    await database.collections.add(collection);
  } catch (error) {
    throw friendlyError(error);
  }
  return collection;
}

export async function renameCollection(
  id: string,
  name: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Collection> {
  const display = cleanText(name);
  if (!display) throw new Error('Collection name is required.');
  const normalisedName = normaliseNameKey(display);
  let updated: Collection | undefined;
  await database.transaction('rw', database.collections, async () => {
    const existing = await database.collections.get(id);
    if (!existing) throw new Error('Collection not found.');
    const clash = await database.collections
      .where('normalisedName')
      .equals(normalisedName)
      .first();
    if (clash && clash.id !== id) {
      throw new Error('A collection with that name already exists.');
    }
    updated = { ...existing, name: display, normalisedName, updatedAt: Date.now() };
    await database.collections.put(updated);
  });
  if (!updated) throw new Error('Collection not found.');
  return updated;
}

export async function deleteCollection(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<boolean> {
  let existed = false;
  await database.transaction(
    'rw',
    [database.collections, database.itemCollections, database.savedViews],
    async () => {
      existed = (await database.collections.get(id)) !== undefined;
      await database.itemCollections.where('collectionId').equals(id).delete();
      await database.collections.delete(id);
      // Saved views referencing this collection lose the stale filter.
      const views = await database.savedViews.toArray();
      for (const view of views) {
        if (view.filters.collectionId === id) {
          const filters = { ...view.filters };
          delete filters.collectionId;
          await database.savedViews.put({
            ...view,
            filters,
            updatedAt: Date.now(),
          });
        }
      }
    },
  );
  return existed;
}

export async function getCollection(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Collection | undefined> {
  return database.collections.get(id);
}

export async function listCollections(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Collection[]> {
  return database.collections.orderBy('normalisedName').toArray();
}

export async function listCollectionsWithCounts(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<CollectionWithCount[]> {
  const collections = await listCollections(database);
  const withCounts: CollectionWithCount[] = [];
  for (const collection of collections) {
    const itemCount = await database.itemCollections
      .where('collectionId')
      .equals(collection.id)
      .count();
    withCounts.push({ ...collection, itemCount });
  }
  return withCounts;
}

/** Set (or clear) one item's membership in one collection, transactionally. */
export async function setItemCollection(
  itemId: string,
  collectionId: string,
  enabled: boolean,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.items, database.collections, database.itemCollections],
    async () => {
      const item = await database.items.get(itemId);
      if (!item) throw new Error('Saved item not found.');
      const collection = await database.collections.get(collectionId);
      if (!collection) throw new Error('Collection not found.');
      const key: [string, string] = [itemId, collectionId];
      const existing = await database.itemCollections.get(key);
      if (enabled && !existing) {
        await database.itemCollections.add({
          itemId,
          collectionId,
          createdAt: Date.now(),
        });
        await database.items.update(itemId, { updatedAt: Date.now() });
      } else if (!enabled && existing) {
        await database.itemCollections.delete(key);
        await database.items.update(itemId, { updatedAt: Date.now() });
      }
    },
  );
}

export async function collectionIdsForItem(
  itemId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<string[]> {
  const rows = await database.itemCollections.where('itemId').equals(itemId).toArray();
  return rows.map((row) => row.collectionId);
}

export async function itemsInCollection(
  collectionId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem[]> {
  const rows = await database.itemCollections
    .where('collectionId')
    .equals(collectionId)
    .toArray();
  const items: SavedItem[] = [];
  for (const row of rows) {
    const item = await database.items.get(row.itemId);
    if (item) items.push(item);
  }
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export interface CollectionAssignment {
  itemId: string;
  collection: Collection;
}

/** All memberships resolved to collection rows (dashboard snapshot). */
export async function listCollectionAssignments(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<CollectionAssignment[]> {
  const rows = await database.itemCollections.toArray();
  const assignments: CollectionAssignment[] = [];
  for (const row of rows) {
    const collection = await database.collections.get(row.collectionId);
    if (collection) assignments.push({ itemId: row.itemId, collection });
  }
  return assignments;
}
