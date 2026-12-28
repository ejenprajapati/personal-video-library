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

/**
 * The single IndexedDB database (DATABASE_SCHEMA §4.9, schema v1 designed
 * complete for all phases). Importable from popup, dashboard, the service
 * worker, and tests — it must never import React or DOM UI code.
 */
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
    this.version(1).stores({
      items:
        'id, &normalisedUrl, sourceKey, contentType, watchStatus, isArchived, seriesId, createdAt, updatedAt',
      collections: 'id, &normalisedName, createdAt',
      tags: 'id, &normalisedName, createdAt',
      series: 'id, title, sourceKey, createdAt',
      itemTags: '[itemId+tagId], itemId, tagId',
      itemCollections: '[itemId+collectionId], itemId, collectionId',
      preferences: 'id',
    });
  }
}

export function createDatabase(name?: string): PersonalLibraryDatabase {
  return new PersonalLibraryDatabase(name);
}

/** App-wide singleton (extension pages + service worker share one origin). */
export const db: PersonalLibraryDatabase = createDatabase();
