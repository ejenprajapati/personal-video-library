/** Shared entity types — single source of truth (ARCHITECTURE §4.7).
 * Field definitions mirror DATABASE_SCHEMA.md exactly. */

export type ContentType =
  | 'video'
  | 'movie'
  | 'tv-series'
  | 'anime'
  | 'playlist'
  | 'bookmark'
  | 'other';

export type WatchStatus =
  | 'want-to-watch'
  | 'watching'
  | 'completed'
  | 'skipped';

export type ViewMode = 'grid' | 'list';

export type CardSize = 'small' | 'medium' | 'large';

export type MaxColumns = 2 | 3 | 4 | 5 | 6;

export type SortOrder =
  | 'created-desc'
  | 'created-asc'
  | 'title-asc'
  | 'updated-desc';

export type TagOrigin = 'manual' | 'suggested';

/** Theme preference (Phase 2.2). Absent on the record means 'system'. */
export type ThemePreference = 'light' | 'dark' | 'system';

export interface SavedItem {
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
  libraryId: string;
  createdAt: number;
  updatedAt: number;
}

export interface Collection {
  id: string;
  name: string;
  normalisedName: string;
  createdAt: number;
  updatedAt: number;
}

export interface Tag {
  id: string;
  name: string;
  normalisedName: string;
  createdAt: number;
}

export interface Series {
  id: string;
  title: string;
  thumbnailUrl?: string;
  description?: string;
  sourceKey?: string;
  sourceName?: string;
  sourceHostname?: string;
  contentType: ContentType;
  createdAt: number;
  updatedAt: number;
}

export interface ItemTag {
  itemId: string;
  tagId: string;
  origin: TagOrigin;
  createdAt: number;
}

export interface ItemCollection {
  itemId: string;
  collectionId: string;
  createdAt: number;
}

export type LibraryKind = 'builtin' | 'custom';

/**
 * A primary library classification (Phase 3.4.3). Every item belongs to
 * exactly one library via `libraryId`. Built-ins have stable IDs
 * (`library-video`, …); custom libraries use UUIDs. `builtinType` is the
 * effective classification used for series compatibility and defaults —
 * for custom libraries it is an associated base type, not a membership rule.
 */
export interface Library {
  id: string;
  name: string;
  normalisedName: string;
  kind: LibraryKind;
  builtinType: Exclude<ContentType, 'other'>;
  description?: string;
  visible: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface SavedViewFilterConfig {
  libraryId?: string;
  contentType?: ContentType;
  sourceKey?: string;
  collectionId?: string;
  tagId?: string;
  watchStatus?: WatchStatus;
  archived?: boolean;
  dateFrom?: number;
  dateTo?: number;
  query?: string;
  sort?: SortOrder | 'recently-added' | 'oldest-added' | 'alphabetical' | 'recently-updated';
}

/** A saved filter definition (Phase 3.4.3). Stores configuration only —
 * never copies of items. */
export interface SavedView {
  id: string;
  name: string;
  normalisedName: string;
  kind: 'system' | 'custom';
  builtinKey?: 'recent' | 'want-to-watch' | 'watching' | 'completed' | 'archived';
  visible: boolean;
  filters: SavedViewFilterConfig;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface UserPreferences {
  id: string;
  viewMode: ViewMode;
  defaultSort: SortOrder;
  smartTagsEnabled: boolean;
  /** Desktop sidebar collapsed preference (Phase 2.1.1). Absent means
   * unset: expanded on wide screens, auto-compact in the 1024–1279px
   * band. No schema migration — preferences is a keyed singleton table. */
  sidebarCollapsed?: boolean;
  /** Theme selection (Phase 2.2). Absent means 'system' (OS preference). */
  theme?: ThemePreference;
  /** Dashboard card density (Phase 3.4.2). Absent means 'medium'. */
  cardSize?: CardSize;
  /** Maximum grid columns on wide screens (Phase 3.4.2). Absent means 4. */
  maxColumns?: MaxColumns;
  /** Timestamp of the most recent JSON backup export (Phase 4). */
  lastExportedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/** Metadata returned by the content extractor / produced by provider rules.
 * Every field is optional: missing metadata must never block a save. */
export interface ExtractedMetadata {
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  creator?: string;
  durationSeconds?: number;
  contentTypeHint?: ContentType;
  /** Raw structured-data @type of the best JSON-LD candidate (classifier input). */
  structuredType?: string;
  /** Raw og:type value (classifier input). */
  ogType?: string;
  /** Classification confidence (Phase 2.3). */
  classificationConfidence?: 'high' | 'medium' | 'low';
  classificationReasons?: string[];
  classificationSource?: 'auto' | 'user';
  seriesName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseYear?: number;
}
