import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import { systemSavedViewSeeds } from '../defaultLibraries';
import type { SavedView, SavedViewFilterConfig } from '../../types/entities';
import { createId } from '../../utils/id';
import { cleanText, normaliseNameKey } from '../../utils/text';

/**
 * Saved library views (Phase 3.4.3): named filter configurations over the
 * existing items — never copies of items. System views mirror the existing
 * watch-status navigation and can be hidden without touching item data.
 */

const WATCH_STATUSES = ['want-to-watch', 'watching', 'completed', 'skipped'] as const;
const CONTENT_TYPES = ['video', 'movie', 'tv-series', 'anime', 'playlist', 'bookmark', 'other'] as const;
const SORTS = ['recently-added', 'oldest-added', 'alphabetical', 'recently-updated', 'created-desc', 'created-asc', 'title-asc', 'updated-desc'] as const;

export function validateViewFilters(input: SavedViewFilterConfig): SavedViewFilterConfig {
  const out: SavedViewFilterConfig = {};
  if (input.libraryId !== undefined) out.libraryId = cleanText(input.libraryId);
  if (input.sourceKey !== undefined) out.sourceKey = cleanText(input.sourceKey);
  if (input.collectionId !== undefined) out.collectionId = cleanText(input.collectionId);
  if (input.tagId !== undefined) out.tagId = cleanText(input.tagId);
  if (input.watchStatus !== undefined) {
    if (!WATCH_STATUSES.includes(input.watchStatus as never)) {
      throw new Error('Choose a valid watch status for this view.');
    }
    out.watchStatus = input.watchStatus;
  }
  if (input.archived !== undefined) out.archived = Boolean(input.archived);
  if (input.contentType !== undefined) {
    if (!CONTENT_TYPES.includes(input.contentType as never)) {
      throw new Error('Choose a valid content type for this view.');
    }
    out.contentType = input.contentType;
  }
  if (input.dateFrom !== undefined) {
    if (!Number.isFinite(input.dateFrom)) throw new Error('Invalid start date for this view.');
    out.dateFrom = input.dateFrom;
  }
  if (input.dateTo !== undefined) {
    if (!Number.isFinite(input.dateTo)) throw new Error('Invalid end date for this view.');
    out.dateTo = input.dateTo;
  }
  if (
    out.dateFrom !== undefined &&
    out.dateTo !== undefined &&
    out.dateFrom > out.dateTo
  ) {
    throw new Error('View start date must be on or before its end date.');
  }
  if (input.query !== undefined) out.query = cleanText(input.query);
  if (input.sort !== undefined) {
    if (!SORTS.includes(input.sort as never)) {
      throw new Error('Choose a valid sort for this view.');
    }
    out.sort = input.sort;
  }
  return out;
}

function friendlyUniqueError(error: unknown): Error {
  if (error instanceof Error && error.name === 'ConstraintError') {
    return new Error('A view with that name already exists.');
  }
  return error instanceof Error ? error : new Error('View operation failed.');
}

/** Idempotent seeding of system views for fresh databases. */
export async function ensureDefaultSavedViews(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<void> {
  await database.transaction('rw', database.savedViews, async () => {
    const existing = new Set((await database.savedViews.toArray()).map((v) => v.id));
    const missing = systemSavedViewSeeds().filter((seed) => !existing.has(seed.id));
    if (missing.length > 0) await database.savedViews.bulkAdd(missing);
  });
}

export async function listSavedViews(
  database: PersonalLibraryDatabase = defaultDb,
  includeHidden = false,
): Promise<SavedView[]> {
  const all = await database.savedViews.toArray();
  return all
    .filter((view) => includeHidden || view.visible)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export async function getSavedView(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedView | undefined> {
  return database.savedViews.get(id);
}

export async function createSavedView(
  input: { name: string; filters: SavedViewFilterConfig },
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedView> {
  const name = cleanText(input.name);
  if (!name) throw new Error('View name is required.');
  const filters = validateViewFilters(input.filters ?? {});
  const existing = await database.savedViews.toArray();
  const maxOrder = existing.reduce((max, v) => Math.max(max, v.sortOrder), -1);
  const view: SavedView = {
    id: createId(),
    name,
    normalisedName: normaliseNameKey(name),
    kind: 'custom',
    visible: true,
    filters,
    sortOrder: maxOrder + 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  try {
    await database.savedViews.add(view);
  } catch (error) {
    throw friendlyUniqueError(error);
  }
  return view;
}

export async function renameSavedView(
  id: string,
  name: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedView> {
  const display = cleanText(name);
  if (!display) throw new Error('View name is required.');
  const normalisedName = normaliseNameKey(display);
  let updated: SavedView | undefined;
  await database.transaction('rw', database.savedViews, async () => {
    const existing = await database.savedViews.get(id);
    if (!existing) throw new Error('View not found.');
    const clash = await database.savedViews
      .where('normalisedName')
      .equals(normalisedName)
      .first();
    if (clash && clash.id !== id) {
      throw new Error('A view with that name already exists.');
    }
    updated = { ...existing, name: display, normalisedName, updatedAt: Date.now() };
    await database.savedViews.put(updated);
  });
  if (!updated) throw new Error('View not found.');
  return updated;
}

export async function updateSavedViewFilters(
  id: string,
  filters: SavedViewFilterConfig,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedView> {
  const validated = validateViewFilters(filters);
  let updated: SavedView | undefined;
  await database.transaction('rw', database.savedViews, async () => {
    const existing = await database.savedViews.get(id);
    if (!existing) throw new Error('View not found.');
    updated = { ...existing, filters: validated, updatedAt: Date.now() };
    await database.savedViews.put(updated);
  });
  if (!updated) throw new Error('View not found.');
  return updated;
}

/**
 * Custom views are physically deleted (definition only — never items).
 * System views are hidden instead so core watch-status entries remain
 * restorable and no status data is touched.
 */
export async function deleteSavedView(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<{ mode: 'deleted' | 'hidden' }> {
  let mode: 'deleted' | 'hidden' = 'deleted';
  await database.transaction('rw', database.savedViews, async () => {
    const existing = await database.savedViews.get(id);
    if (!existing) throw new Error('View not found.');
    if (existing.kind === 'system') {
      mode = 'hidden';
      await database.savedViews.put({
        ...existing,
        visible: false,
        updatedAt: Date.now(),
      });
      return;
    }
    await database.savedViews.delete(id);
  });
  return { mode };
}

export async function setSavedViewVisible(
  id: string,
  visible: boolean,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedView> {
  let updated: SavedView | undefined;
  await database.transaction('rw', database.savedViews, async () => {
    const existing = await database.savedViews.get(id);
    if (!existing) throw new Error('View not found.');
    updated = { ...existing, visible, updatedAt: Date.now() };
    await database.savedViews.put(updated);
  });
  if (!updated) throw new Error('View not found.');
  return updated;
}
