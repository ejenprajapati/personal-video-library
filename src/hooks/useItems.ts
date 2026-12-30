import { useLiveQuery } from 'dexie-react-hooks';
import { listAllItems, recentItems, getItem } from '../db/services/items';
import { queryPreferences } from '../db/services/preferences';
import {
  listCollectionsWithCounts,
  collectionIdsForItem,
  type CollectionWithCount,
} from '../db/services/collections';
import {
  listTagAssignments,
  listTagsWithCounts,
  tagsForItem,
  type TagAssignment,
} from '../db/services/tags';
import { listCollectionAssignments, type CollectionAssignment } from '../db/services/collections';
import { listSeries, seriesEpisodes } from '../db/services/series';
import { listLibraries, listLibrariesWithCounts, type LibraryWithCount } from '../db/services/libraries';
import { listSavedViews } from '../db/services/savedViews';
import type { Library, SavedItem, SavedView, Series, Tag, UserPreferences } from '../types/entities';

/** Reactive library reads over Dexie (ARCHITECTURE §7). Components consume
 * these hooks; they never query Dexie directly. */

export function useAllItems(): SavedItem[] | undefined {
  return useLiveQuery(() => listAllItems(), []);
}

export function useRecentItems(limit = 5): SavedItem[] | undefined {
  return useLiveQuery(() => recentItems(limit), [limit]);
}

export function useItem(id: string | null | undefined): SavedItem | undefined {
  return useLiveQuery(async () => (id ? getItem(id) : undefined), [id]);
}

export function usePreferences(): UserPreferences | undefined {
  // Read-only querier only — liveQuery forbids readwrite transactions.
  return useLiveQuery(() => queryPreferences(), []);
}

export function useCollectionsWithCounts(): CollectionWithCount[] | undefined {
  return useLiveQuery(() => listCollectionsWithCounts(), []);
}

export function useTagsWithCounts(): Array<Tag & { itemCount: number }> | undefined {
  return useLiveQuery(() => listTagsWithCounts(), []);
}

export function useTagsForItem(itemId: string): Tag[] | undefined {
  return useLiveQuery(() => tagsForItem(itemId), [itemId]);
}

export function useCollectionIdsForItem(itemId: string): string[] | undefined {
  return useLiveQuery(() => collectionIdsForItem(itemId), [itemId]);
}

export function useTagAssignments(): TagAssignment[] | undefined {
  return useLiveQuery(() => listTagAssignments(), []);
}

export function useCollectionAssignments(): CollectionAssignment[] | undefined {
  return useLiveQuery(() => listCollectionAssignments(), []);
}

export function useSeriesList(): Series[] | undefined {
  return useLiveQuery(() => listSeries(), []);
}

export function useLibraries(includeHidden = false): Library[] | undefined {
  return useLiveQuery(() => listLibraries(undefined, includeHidden), [includeHidden]);
}

export function useLibrariesWithCounts(
  includeHidden = false,
): LibraryWithCount[] | undefined {
  return useLiveQuery(
    () => listLibrariesWithCounts(undefined, includeHidden),
    [includeHidden],
  );
}

export function useSavedViews(includeHidden = false): SavedView[] | undefined {
  return useLiveQuery(() => listSavedViews(undefined, includeHidden), [includeHidden]);
}

export function useSeriesEpisodes(seriesId: string | null): SavedItem[] | undefined {
  return useLiveQuery(
    async () => (seriesId ? seriesEpisodes(seriesId) : undefined),
    [seriesId],
  );
}
