import Dexie, { type Table } from 'dexie';
import type {
  Collection,
  ItemCollection,
  ItemTag,
  Library,
  SavedItem,
  SavedView,
  Series,
  Tag,
  UserPreferences,
} from '../types/entities';
import {
  builtinLibraryIdForType,
  builtinLibrarySeeds,
  systemSavedViewSeeds,
} from './defaultLibraries';
import { normaliseUrl } from '../services/url/normalise';
import { parseHttpUrl } from '../utils/url';

/**
 * The single IndexedDB database (DATABASE_SCHEMA §4.9). Importable from
 * popup, dashboard, the service worker, and tests — it must never import
 * React or DOM UI code.
 *
 * v1: schema complete for all phases.
 * v2 (Phase 2): same tables/fields; upgrade recomputes every item's
 * normalisedUrl with the provider-aware normaliser (YouTube equivalence)
 * and drops later duplicates that collide under the new keys, keeping the
 * earliest item and deleting only the duplicate's join rows.
 * v3 (Phase 3.4.3): adds libraries/savedViews tables, seeds built-in
 * libraries/views with stable IDs, and backfills each item's primary
 * `libraryId` from its legacy `contentType` (`other`/unknown -> bookmark).
 * Item IDs and all relationships are preserved; `contentType` is kept as
 * the denormalised effective builtin type kept in sync by services.
 */

const SCHEMA_V1 = {
  items:
    'id, &normalisedUrl, sourceKey, contentType, watchStatus, isArchived, seriesId, createdAt, updatedAt',
  collections: 'id, &normalisedName, createdAt',
  tags: 'id, &normalisedName, createdAt',
  series: 'id, title, sourceKey, createdAt',
  itemTags: '[itemId+tagId], itemId, tagId',
  itemCollections: '[itemId+collectionId], itemId, collectionId',
  preferences: 'id',
} as const;

export class PersonalLibraryDatabase extends Dexie {
  items!: Table<SavedItem, string>;
  collections!: Table<Collection, string>;
  tags!: Table<Tag, string>;
  series!: Table<Series, string>;
  itemTags!: Table<ItemTag, [string, string]>;
  itemCollections!: Table<ItemCollection, [string, string]>;
  preferences!: Table<UserPreferences, string>;
  libraries!: Table<Library, string>;
  savedViews!: Table<SavedView, string>;

  constructor(name = 'personal-video-library') {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(2)
      .stores(SCHEMA_V1)
      .upgrade(async (tx) => {
        const itemsTable = tx.table<SavedItem, string>('items');
        const items = await itemsTable.toArray();
        items.sort((a, b) => a.createdAt - b.createdAt);
        const seen = new Set<string>();
        for (const item of items) {
          const parsed = parseHttpUrl(item.originalUrl);
          if (!parsed) continue;
          const key = normaliseUrl(parsed);
          if (seen.has(key)) {
            await tx
              .table('itemTags')
              .where('itemId')
              .equals(item.id)
              .delete();
            await tx
              .table('itemCollections')
              .where('itemId')
              .equals(item.id)
              .delete();
            await itemsTable.delete(item.id);
            continue;
          }
          seen.add(key);
          if (item.normalisedUrl !== key) {
            await itemsTable.update(item.id, { normalisedUrl: key });
          }
        }
      });
    this.version(3)
      .stores({
        ...SCHEMA_V1,
        items:
          'id, &normalisedUrl, sourceKey, libraryId, watchStatus, isArchived, seriesId, createdAt, updatedAt',
        libraries: 'id, &normalisedName, builtinType, kind',
        savedViews: 'id, &normalisedName, kind',
      })
      .upgrade(async (tx) => {
        const now = Date.now();
        await tx.table<Library, string>('libraries').bulkAdd(builtinLibrarySeeds(now));
        await tx.table<SavedView, string>('savedViews').bulkAdd(systemSavedViewSeeds(now));
        const itemsTable = tx.table<SavedItem, string>('items');
        const items = await itemsTable.toArray();
        for (const item of items) {
          const builtinType =
            item.contentType === 'other' || !item.contentType
              ? 'bookmark'
              : item.contentType;
          await itemsTable.update(item.id, {
            libraryId: builtinLibraryIdForType(builtinType),
            contentType: builtinType,
          } as Partial<SavedItem>);
        }
      });
  }
}

export function createDatabase(name?: string): PersonalLibraryDatabase {
  return new PersonalLibraryDatabase(name);
}

/** App-wide singleton (extension pages + service worker share one origin). */
export const db: PersonalLibraryDatabase = createDatabase();
