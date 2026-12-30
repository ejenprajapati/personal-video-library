import { db } from '../../db/database';
import type { SearchItemContext } from './types';

/** Denormalised read snapshot for one search query. This is one read
 * transaction and does not load thumbnails as blobs or touch React state. */
export async function loadLibrarySearchSnapshot(): Promise<SearchItemContext[]> {
  return db.transaction(
    'r',
    [db.items, db.tags, db.itemTags, db.collections, db.itemCollections, db.series, db.libraries],
    async () => {
      const [items, tags, itemTags, collections, itemCollections, series, libraries] = await Promise.all([
        db.items.toArray(),
        db.tags.toArray(),
        db.itemTags.toArray(),
        db.collections.toArray(),
        db.itemCollections.toArray(),
        db.series.toArray(),
        db.libraries.toArray(),
      ]);
      const tagById = new Map(tags.map((tag) => [tag.id, tag]));
      const collectionById = new Map(collections.map((collection) => [collection.id, collection]));
      const seriesById = new Map(series.map((entry) => [entry.id, entry]));
      const libraryById = new Map(libraries.map((library) => [library.id, library]));

      return items.map((item) => {
        const joinedTags = itemTags.filter((row) => row.itemId === item.id);
        const tagNames = joinedTags
          .map((row) => tagById.get(row.tagId)?.name)
          .filter((name): name is string => Boolean(name));
        const tagIds = joinedTags
          .map((row) => row.tagId)
          .filter((tagId) => tagById.has(tagId));

        const joinedCollections = itemCollections.filter((row) => row.itemId === item.id);
        const collectionNames = joinedCollections
          .map((row) => collectionById.get(row.collectionId)?.name)
          .filter((name): name is string => Boolean(name));
        const collectionIds = joinedCollections
          .map((row) => row.collectionId)
          .filter((collectionId) => collectionById.has(collectionId));

        return {
          item,
          tagNames,
          tagIds,
          collectionNames,
          collectionIds,
          seriesName: item.seriesId ? seriesById.get(item.seriesId)?.title : undefined,
          library: item.libraryId ? libraryById.get(item.libraryId) : undefined,
        };
      });
    },
  );
}
