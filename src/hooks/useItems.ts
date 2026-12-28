import { useLiveQuery } from 'dexie-react-hooks';
import { listAllItems, recentItems } from '../db/services/items';
import { getPreferences } from '../db/services/preferences';
import type { SavedItem, UserPreferences } from '../types/entities';

/** Reactive library reads over Dexie (ARCHITECTURE §7). Components consume
 * these hooks; they never query Dexie directly. */

export function useAllItems(): SavedItem[] | undefined {
  return useLiveQuery(() => listAllItems(), []);
}

export function useRecentItems(limit = 5): SavedItem[] | undefined {
  return useLiveQuery(() => recentItems(limit), [limit]);
}

export function usePreferences(): UserPreferences | undefined {
  return useLiveQuery(() => getPreferences(), []);
}
