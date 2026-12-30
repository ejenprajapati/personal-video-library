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
} from '../../types/entities';

export type ImportMode = 'merge' | 'replace';

export interface ValidatedBackupData {
  sourceVersion: 1 | 2;
  exportedAt: string;
  items: SavedItem[];
  collections: Collection[];
  tags: Tag[];
  series: Series[];
  itemTags: ItemTag[];
  itemCollections: ItemCollection[];
  libraries: Library[];
  savedViews: SavedView[];
  preferences: UserPreferences | null;
  duplicateItemUrlsInFile: string[];
}

export interface BackupValidationResult {
  valid: boolean;
  sourceVersion?: 1 | 2;
  exportedAt?: string;
  data?: ValidatedBackupData;
  errors: string[];
  warnings: string[];
}

export interface BackupCounts {
  items: number;
  collections: number;
  tags: number;
  series: number;
  itemTags: number;
  itemCollections: number;
  libraries: number;
  savedViews: number;
  hasPreferences: boolean;
}

export interface BackupPreview {
  valid: boolean;
  sourceVersion?: 1 | 2;
  exportedAt?: string;
  counts?: BackupCounts;
  newItems?: number;
  duplicateItems?: number;
  duplicateItemsInFile?: number;
  errors: string[];
  warnings: string[];
  canReplace: boolean;
}

export interface ImportReport {
  mode: ImportMode;
  sourceVersion: 1 | 2;
  importedItems: number;
  skippedDuplicateItems: number;
  collectionsAdded: number;
  collectionsReused: number;
  tagsAdded: number;
  tagsReused: number;
  seriesAdded: number;
  seriesReused: number;
  librariesAdded: number;
  librariesReused: number;
  savedViewsAdded: number;
  savedViewsReused: number;
  itemTagsAdded: number;
  itemCollectionsAdded: number;
  warnings: string[];
}
