import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import type { Tag, TagOrigin } from '../../types/entities';
import { createId } from '../../utils/id';
import { cleanText, normaliseNameKey } from '../../utils/text';

/**
 * Tags (DATABASE_SCHEMA §4.4/§4.6, SPEC FR-16/17). One Tag row per
 * normalised name (first-seen display casing wins); per-item origin
 * (manual vs accepted-suggestion) lives on the itemTags join row.
 */

export interface TagWithCount extends Tag {
  itemCount: number;
}

export function displayTagName(name: string): string | undefined {
  return cleanText(name);
}

export async function getOrCreateTag(
  name: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Tag> {
  const display = cleanText(name);
  if (!display) throw new Error('Tag name is required.');
  const normalisedName = normaliseNameKey(display);
  let tag: Tag | undefined;
  await database.transaction('rw', database.tags, async () => {
    tag = await database.tags.where('normalisedName').equals(normalisedName).first();
    if (!tag) {
      tag = { id: createId(), name: display, normalisedName, createdAt: Date.now() };
      try {
        await database.tags.add(tag);
      } catch (error) {
        if (error instanceof Error && error.name === 'ConstraintError') {
          tag = await database.tags
            .where('normalisedName')
            .equals(normalisedName)
            .first();
        }
        if (!tag) throw error;
      }
    }
  });
  if (!tag) throw new Error('Tag could not be created.');
  return tag;
}

export async function renameTag(
  id: string,
  name: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Tag> {
  const display = cleanText(name);
  if (!display) throw new Error('Tag name is required.');
  const normalisedName = normaliseNameKey(display);
  let updated: Tag | undefined;
  await database.transaction('rw', database.tags, async () => {
    const existing = await database.tags.get(id);
    if (!existing) throw new Error('Tag not found.');
    const clash = await database.tags
      .where('normalisedName')
      .equals(normalisedName)
      .first();
    if (clash && clash.id !== id) {
      throw new Error('A tag with that name already exists.');
    }
    updated = { ...existing, name: display, normalisedName };
    await database.tags.put(updated);
  });
  if (!updated) throw new Error('Tag not found.');
  return updated;
}

/** Deleting a tag removes its join rows only — items survive. */
export async function deleteTag(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<boolean> {
  let existed = false;
  await database.transaction(
    'rw',
    [database.tags, database.itemTags, database.savedViews],
    async () => {
      existed = (await database.tags.get(id)) !== undefined;
      await database.itemTags.where('tagId').equals(id).delete();
      await database.tags.delete(id);
      // Saved views referencing this tag lose the stale filter.
      const views = await database.savedViews.toArray();
      for (const view of views) {
        if (view.filters.tagId === id) {
          const filters = { ...view.filters };
          delete filters.tagId;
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

export async function getTag(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Tag | undefined> {
  return database.tags.get(id);
}

export async function listTags(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Tag[]> {
  return database.tags.orderBy('normalisedName').toArray();
}

export async function listTagsWithCounts(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<TagWithCount[]> {
  const tags = await listTags(database);
  const withCounts: TagWithCount[] = [];
  for (const tag of tags) {
    const itemCount = await database.itemTags.where('tagId').equals(tag.id).count();
    withCounts.push({ ...tag, itemCount });
  }
  return withCounts;
}

/**
 * Assign a tag (by name, creating it if needed) with an origin.
 * Manual assignment upgrades an existing suggested row to manual;
 * re-accepting a suggestion never downgrades a manual row.
 */
export async function assignTagByName(
  itemId: string,
  name: string,
  origin: TagOrigin = 'manual',
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Tag> {
  const tag = await getOrCreateTag(name, database);
  await database.transaction(
    'rw',
    [database.items, database.tags, database.itemTags],
    async () => {
      const item = await database.items.get(itemId);
      if (!item) throw new Error('Saved item not found.');
      const key: [string, string] = [itemId, tag.id];
      const existing = await database.itemTags.get(key);
      if (!existing) {
        await database.itemTags.add({ itemId, tagId: tag.id, origin, createdAt: Date.now() });
        await database.items.update(itemId, { updatedAt: Date.now() });
      } else if (origin === 'manual' && existing.origin !== 'manual') {
        await database.itemTags.put({ ...existing, origin: 'manual' });
        await database.items.update(itemId, { updatedAt: Date.now() });
      }
    },
  );
  return tag;
}

export async function assignTagById(
  itemId: string,
  tagId: string,
  origin: TagOrigin = 'manual',
  database: PersonalLibraryDatabase = defaultDb,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.items, database.tags, database.itemTags],
    async () => {
      const item = await database.items.get(itemId);
      if (!item) throw new Error('Saved item not found.');
      const tag = await database.tags.get(tagId);
      if (!tag) throw new Error('Tag not found.');
      const key: [string, string] = [itemId, tagId];
      const existing = await database.itemTags.get(key);
      if (!existing) {
        await database.itemTags.add({ itemId, tagId, origin, createdAt: Date.now() });
        await database.items.update(itemId, { updatedAt: Date.now() });
      } else if (origin === 'manual' && existing.origin !== 'manual') {
        await database.itemTags.put({ ...existing, origin: 'manual' });
        await database.items.update(itemId, { updatedAt: Date.now() });
      }
    },
  );
}

export async function removeTagFromItem(
  itemId: string,
  tagId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<void> {
  await database.transaction('rw', [database.items, database.itemTags], async () => {
    const existing = await database.itemTags.get([itemId, tagId]);
    if (existing) {
      await database.itemTags.delete([itemId, tagId]);
      await database.items.update(itemId, { updatedAt: Date.now() });
    }
  });
}

export async function tagsForItem(
  itemId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Tag[]> {
  const rows = await database.itemTags.where('itemId').equals(itemId).toArray();
  const tags: Tag[] = [];
  for (const row of rows) {
    const tag = await database.tags.get(row.tagId);
    if (tag) tags.push(tag);
  }
  return tags.sort((a, b) => a.normalisedName.localeCompare(b.normalisedName));
}

export interface TagAssignment {
  itemId: string;
  tag: Tag;
  origin: TagOrigin;
}

/** All assignments resolved to tag rows (dashboard snapshot). */
export async function listTagAssignments(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<TagAssignment[]> {
  const rows = await database.itemTags.toArray();
  const assignments: TagAssignment[] = [];
  for (const row of rows) {
    const tag = await database.tags.get(row.tagId);
    if (tag) assignments.push({ itemId: row.itemId, tag, origin: row.origin });
  }
  return assignments;
}
