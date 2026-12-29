import Dexie, { type Table } from 'dexie';
import type {
  Collection,
  ItemCollection,
  ItemTag,
  SavedItem,
  Series,
  Tag,
  UserPreferences,
} from '../types/entities';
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
  }
}

export function createDatabase(name?: string): PersonalLibraryDatabase {
  return new PersonalLibraryDatabase(name);
}

/** App-wide singleton (extension pages + service worker share one origin). */
export const db: PersonalLibraryDatabase = createDatabase();
