import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import type {
  CardSize,
  MaxColumns,
  SortOrder,
  ThemePreference,
  UserPreferences,
  ViewMode,
} from '../../types/entities';

export const PREFERENCES_ID = 'preferences';

export function defaultPreferences(now = Date.now()): UserPreferences {
  return {
    id: PREFERENCES_ID,
    viewMode: 'grid',
    defaultSort: 'created-desc',
    smartTagsEnabled: true,
    cardSize: 'medium',
    maxColumns: 4,
    createdAt: now,
    updatedAt: now,
  };
}

/** Get-or-create the singleton preferences record inside one transaction,
 * so concurrent contexts can never race two singletons into existence. */
export async function getPreferences(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<UserPreferences> {
  let prefs: UserPreferences | undefined;
  await database.transaction('rw', database.preferences, async () => {
    prefs = await database.preferences.get(PREFERENCES_ID);
    if (!prefs) {
      prefs = defaultPreferences();
      await database.preferences.add(prefs);
    }
  });
  if (!prefs) throw new Error('Preferences could not be loaded.');
  return prefs;
}

/**
 * Read-only preferences query for useLiveQuery queriers: Dexie liveQuery
 * forbids readwrite transactions, so get-or-create must NOT be used there.
 * Returns in-memory defaults (never written) when the row is absent; the
 * singleton row is normally created by the worker's onInstalled handler
 * via getPreferences().
 */
export async function queryPreferences(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<UserPreferences> {
  const existing = await database.preferences.get(PREFERENCES_ID);
  return existing ?? defaultPreferences(0);
}

export interface PreferencesPatch {
  viewMode?: ViewMode;
  defaultSort?: SortOrder;
  smartTagsEnabled?: boolean;
  sidebarCollapsed?: boolean;
  theme?: ThemePreference;
  cardSize?: CardSize;
  maxColumns?: MaxColumns;
  lastExportedAt?: number;
}

export async function updatePreferences(
  patch: PreferencesPatch,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<UserPreferences> {
  let updated: UserPreferences | undefined;
  await database.transaction('rw', database.preferences, async () => {
    const existing =
      (await database.preferences.get(PREFERENCES_ID)) ?? defaultPreferences();
    updated = {
      ...existing,
      viewMode: patch.viewMode ?? existing.viewMode,
      defaultSort: patch.defaultSort ?? existing.defaultSort,
      smartTagsEnabled: patch.smartTagsEnabled ?? existing.smartTagsEnabled,
      sidebarCollapsed: patch.sidebarCollapsed ?? existing.sidebarCollapsed,
      theme: patch.theme ?? existing.theme,
      cardSize: patch.cardSize ?? existing.cardSize,
      maxColumns: patch.maxColumns ?? existing.maxColumns,
      lastExportedAt: patch.lastExportedAt ?? existing.lastExportedAt,
      updatedAt: Date.now(),
    };
    await database.preferences.put(updated);
  });
  if (!updated) throw new Error('Preferences could not be saved.');
  return updated;
}
