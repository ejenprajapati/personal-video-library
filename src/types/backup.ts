import type {
  CardSize,
  ContentType,
  LibraryKind,
  MaxColumns,
  SavedViewFilterConfig,
  SortOrder,
  TagOrigin,
  ThemePreference,
  ViewMode,
  WatchStatus,
} from './entities';

/**
 * Versioned JSON backup envelope (DATABASE_SCHEMA §8, §9).
 * Timestamps are ISO-8601 strings in backup files and epoch-ms numbers in
 * Dexie. Optional undefined fields are omitted during serialisation.
 *
 * v1 (legacy): items, collections, tags, series, itemTags, itemCollections,
 *              preferences (no libraries / savedViews / item.libraryId).
 * v2 (current, matches DB v3): adds libraries, savedViews, and item.libraryId.
 */

export const BACKUP_FORMAT = 'personal-video-library-backup' as const;
export const CURRENT_BACKUP_VERSION = 2 as const;

export interface SerializedSavedItem {
  id: string;
  originalUrl: string;
  normalisedUrl?: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  creator?: string;
  durationSeconds?: number;
  sourceKey: string;
  sourceName: string;
  sourceHostname: string;
  contentType: ContentType;
  libraryId?: string;
  watchStatus: WatchStatus;
  isArchived: boolean;
  notes?: string;
  seriesId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseYear?: number;
  classificationConfidence?: 'high' | 'medium' | 'low';
  classificationReasons?: string[];
  classificationSource?: 'auto' | 'user';
  createdAt: string;
  updatedAt: string;
}

export interface SerializedCollection {
  id: string;
  name: string;
  normalisedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedTag {
  id: string;
  name: string;
  normalisedName: string;
  createdAt: string;
}

export interface SerializedSeries {
  id: string;
  title: string;
  thumbnailUrl?: string;
  description?: string;
  sourceKey?: string;
  sourceName?: string;
  sourceHostname?: string;
  contentType: ContentType;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedItemTag {
  itemId: string;
  tagId: string;
  origin: TagOrigin;
  createdAt: string;
}

export interface SerializedItemCollection {
  itemId: string;
  collectionId: string;
  createdAt: string;
}

export interface SerializedLibrary {
  id: string;
  name: string;
  normalisedName: string;
  kind: LibraryKind;
  builtinType: Exclude<ContentType, 'other'>;
  description?: string;
  visible: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedSavedView {
  id: string;
  name: string;
  normalisedName: string;
  kind: 'system' | 'custom';
  builtinKey?: 'recent' | 'want-to-watch' | 'watching' | 'completed' | 'archived';
  visible: boolean;
  filters: SavedViewFilterConfig;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedUserPreferences {
  id: string;
  viewMode: ViewMode;
  defaultSort: SortOrder;
  smartTagsEnabled: boolean;
  sidebarCollapsed?: boolean;
  theme?: ThemePreference;
  cardSize?: CardSize;
  maxColumns?: MaxColumns;
  lastExportedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackupFileV1 {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  data: {
    items: SerializedSavedItem[];
    collections: SerializedCollection[];
    tags: SerializedTag[];
    series: SerializedSeries[];
    itemTags: SerializedItemTag[];
    itemCollections: SerializedItemCollection[];
    preferences: SerializedUserPreferences | null;
  };
}

export interface BackupFileV2 {
  format: typeof BACKUP_FORMAT;
  version: 2;
  exportedAt: string;
  data: {
    items: SerializedSavedItem[];
    collections: SerializedCollection[];
    tags: SerializedTag[];
    series: SerializedSeries[];
    itemTags: SerializedItemTag[];
    itemCollections: SerializedItemCollection[];
    libraries: SerializedLibrary[];
    savedViews: SerializedSavedView[];
    preferences: SerializedUserPreferences | null;
  };
}

export type BackupFile = BackupFileV1 | BackupFileV2;
