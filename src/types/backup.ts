import type {
  Collection,
  ItemCollection,
  ItemTag,
  SavedItem,
  Series,
  Tag,
  UserPreferences,
} from './entities';

/** Versioned JSON backup envelope (DATABASE_SCHEMA §8). Serialised in
 * Phase 4; the shape is fixed here from Phase 1 so types never drift.
 * NOTE: timestamps are epoch-ms numbers in the DB and ISO-8601 strings in
 * the file — conversion happens at the backup boundary in Phase 4. */
export interface BackupFile {
  format: 'personal-video-library-backup';
  version: 1;
  exportedAt: string;
  data: {
    items: SavedItem[];
    collections: Collection[];
    tags: Tag[];
    series: Series[];
    itemTags: ItemTag[];
    itemCollections: ItemCollection[];
    preferences: UserPreferences | null;
  };
}
