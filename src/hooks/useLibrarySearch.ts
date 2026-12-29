import { useEffect, useMemo, useState } from 'react';
import { loadLibrarySearchSnapshot } from '../services/search/useLibrarySnapshot';
import {
  executeLibrarySearch,
  toSearchDocument,
} from '../services/search/librarySearch';
import type { LibraryFilters, LibrarySort, SearchItemContext } from '../services/search/types';
import type { SavedItem } from '../types/entities';

export function useLibrarySearch(
  query: string,
  filters: LibraryFilters,
  sort: LibrarySort,
  refreshKey?: number,
): {
  items: SavedItem[];
  loading: boolean;
  contexts: SearchItemContext[];
} {
  const [contexts, setContexts] = useState<SearchItemContext[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void loadLibrarySearchSnapshot()
      .then((next) => {
        if (!cancelled) setContexts(next);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const items = useMemo(() => {
    const documents = contexts.map(toSearchDocument);
    return executeLibrarySearch(contexts, documents, query, filters, sort);
  }, [contexts, query, filters, sort]);

  return { items, loading, contexts };
}
