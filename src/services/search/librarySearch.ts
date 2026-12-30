import MiniSearch from 'minisearch';
import type { SavedItem } from '../../types/entities';
import { builtinLibraryIdForType } from '../../db/defaultLibraries';
import type {
  LibraryFilters,
  LibrarySearchDocument,
  LibrarySort,
  SearchItemContext,
} from './types';

/**
 * Dedicated global search service (Phase 3). Builds a MiniSearch index over
 * a denormalised snapshot. Search and filtering compose with pure functions;
 * no entire-DB load is needed by React components outside this snapshot.
 */

export function toSearchDocument(context: SearchItemContext): LibrarySearchDocument {
  const { item, tagNames, collectionNames, seriesName, library } = context;
  return {
    id: item.id,
    title: item.title,
    sourceName: item.sourceName,
    description: item.description ?? '',
    creator: item.creator ?? '',
    tags: tagNames.join(' '),
    collections: collectionNames.join(' '),
    seriesName: seriesName ?? '',
    library: library ? `${library.name} ${library.builtinType}` : item.contentType,
    url: item.originalUrl,
  };
}

export function buildLibrarySearchIndex(documents: LibrarySearchDocument[]) {
  const index = new MiniSearch<LibrarySearchDocument>({
    fields: ['title', 'sourceName', 'description', 'creator', 'tags', 'collections', 'seriesName', 'library', 'url'],
    storeFields: ['id'],
    searchOptions: {
      prefix: true,
      fuzzy: 0.15,
      combineWith: 'AND',
      boost: {
        title: 5,
        seriesName: 3,
        library: 3,
        tags: 3,
        collections: 3,
        creator: 2,
        sourceName: 2,
        description: 1,
        url: 0.5,
      },
    },
  });
  index.addAll(documents);
  return index;
}

export function searchDocumentIds(
  index: ReturnType<typeof buildLibrarySearchIndex>,
  query: string,
): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const results = index.search(trimmed);
  return results.map((result) => String(result.id));
}

export function applyLibraryFilters(
  contexts: SearchItemContext[],
  filters: LibraryFilters,
): SearchItemContext[] {
  return contexts.filter(({ item, tagIds, collectionIds }) => {
    if (filters.libraryId) {
      const effectiveLibraryId =
        item.libraryId ?? builtinLibraryIdForType(item.contentType);
      if (effectiveLibraryId !== filters.libraryId) return false;
    }
    if (filters.sourceKey && item.sourceKey !== filters.sourceKey) return false;
    if (filters.contentType) {
      const effectiveType = item.contentType === 'other' ? 'bookmark' : item.contentType;
      if (effectiveType !== filters.contentType) return false;
    }
    if (filters.collectionId && !collectionIds.includes(filters.collectionId)) return false;
    if (filters.tagId && !tagIds.includes(filters.tagId)) return false;
    if (filters.watchStatus && item.watchStatus !== filters.watchStatus) return false;
    if (filters.archived !== undefined && item.isArchived !== filters.archived) return false;
    if (filters.dateFrom !== undefined && item.createdAt < filters.dateFrom) return false;
    if (filters.dateTo !== undefined && item.createdAt > filters.dateTo) return false;
    return true;
  });
}

export function sortSearchContexts(
  contexts: SearchItemContext[],
  sort: LibrarySort,
): SearchItemContext[] {
  const copied = [...contexts];
  switch (sort) {
    case 'oldest-added':
      return copied.sort((a, b) => a.item.createdAt - b.item.createdAt);
    case 'alphabetical':
      return copied.sort((a, b) =>
        a.item.title.localeCompare(b.item.title, undefined, {
          sensitivity: 'base',
        }),
      );
    case 'recently-updated':
      return copied.sort((a, b) => b.item.updatedAt - a.item.updatedAt);
    case 'recently-added':
    default:
      return copied.sort((a, b) => b.item.createdAt - a.item.createdAt);
  }
}

/** Complete search pipeline: query ranking (if any) → AND filters → sorting. */
export function executeLibrarySearch(
  contexts: SearchItemContext[],
  documents: LibrarySearchDocument[],
  query: string,
  filters: LibraryFilters,
  sort: LibrarySort,
): SavedItem[] {
  const index = buildLibrarySearchIndex(documents);
  const ranked = searchDocumentIds(index, query);
  let filtered = contexts;
  if (query.trim()) {
    const rankedSet = new Set(ranked);
    filtered = contexts.filter(({ item }) => rankedSet.has(item.id));
  }
  filtered = applyLibraryFilters(filtered, filters);
  const rankedIndex = new Map(ranked.map((id, indexPosition) => [id, indexPosition]));
  const sorted = sortSearchContexts(filtered, sort);
  if (query.trim()) {
    sorted.sort((a, b) => {
      const aRank = rankedIndex.get(a.item.id) ?? Number.MAX_SAFE_INTEGER;
      const bRank = rankedIndex.get(b.item.id) ?? Number.MAX_SAFE_INTEGER;
      return aRank - bRank;
    });
  }
  return sorted.map(({ item }) => item);
}
