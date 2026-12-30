import type { Library, SavedItem } from '../../types/entities';

export interface LibrarySearchDocument {
  id: string;
  title: string;
  sourceName: string;
  description: string;
  creator: string;
  tags: string;
  collections: string;
  seriesName: string;
  library: string;
  url: string;
}

export interface LibraryFilters {
  libraryId?: string;
  sourceKey?: string;
  contentType?: string;
  collectionId?: string;
  tagId?: string;
  watchStatus?: string;
  archived?: boolean;
  dateFrom?: number;
  dateTo?: number;
}

export type LibrarySort =
  | 'recently-added'
  | 'oldest-added'
  | 'alphabetical'
  | 'recently-updated';

export interface SearchItemContext {
  item: SavedItem;
  tagNames: string[];
  tagIds: string[];
  collectionNames: string[];
  collectionIds: string[];
  seriesName?: string;
  library?: Library;
}
