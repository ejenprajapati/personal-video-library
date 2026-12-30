import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import {
  builtinLibrarySeeds,
  UNCATEGORIZED_LIBRARY_ID,
} from '../defaultLibraries';
import type { ContentType, Library } from '../../types/entities';
import { createId } from '../../utils/id';
import { cleanText, normaliseNameKey } from '../../utils/text';
import { ensureDefaultSavedViews } from './savedViews';

/**
 * Primary libraries (Phase 3.4.3). Every item has exactly one `libraryId`;
 * built-ins are seeded physical rows with stable IDs so renaming/hiding
 * never rewrites items. Collections stay separate many-to-many groupings.
 */

export type AssociatedBuiltinType = Exclude<ContentType, 'other'>;

const ASSOCIATED_TYPES: AssociatedBuiltinType[] = [
  'video',
  'movie',
  'tv-series',
  'anime',
  'playlist',
  'bookmark',
];

function validateAssociatedType(value: string): AssociatedBuiltinType {
  if (!ASSOCIATED_TYPES.includes(value as AssociatedBuiltinType)) {
    throw new Error('Choose a valid associated content type.');
  }
  return value as AssociatedBuiltinType;
}

function friendlyUniqueError(error: unknown): Error {
  if (error instanceof Error && error.name === 'ConstraintError') {
    return new Error('A library with that name already exists.');
  }
  return error instanceof Error ? error : new Error('Library operation failed.');
}

/** Idempotent seeding for fresh databases (migration seeds upgraded ones). */
export async function ensureDefaultLibrariesAndViews(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<void> {
  await database.transaction('rw', [database.libraries, database.savedViews], async () => {
    const existing = new Set((await database.libraries.toArray()).map((l) => l.id));
    const missing = builtinLibrarySeeds().filter((seed) => !existing.has(seed.id));
    if (missing.length > 0) await database.libraries.bulkAdd(missing);
  });
  await ensureDefaultSavedViews(database);
}

export async function listLibraries(
  database: PersonalLibraryDatabase = defaultDb,
  includeHidden = false,
): Promise<Library[]> {
  const all = await database.libraries.toArray();
  return all
    .filter((library) => includeHidden || library.visible)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export async function getLibrary(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Library | undefined> {
  return database.libraries.get(id);
}

export async function createCustomLibrary(
  input: { name: string; builtinType: string; description?: string },
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Library> {
  const name = cleanText(input.name);
  if (!name) throw new Error('Library name is required.');
  const builtinType = validateAssociatedType(input.builtinType);
  const existing = await database.libraries.toArray();
  const maxOrder = existing.reduce((max, l) => Math.max(max, l.sortOrder), -1);
  const library: Library = {
    id: createId(),
    name,
    normalisedName: normaliseNameKey(name),
    kind: 'custom',
    builtinType,
    description: cleanText(input.description),
    visible: true,
    sortOrder: maxOrder + 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  try {
    await database.libraries.add(library);
  } catch (error) {
    throw friendlyUniqueError(error);
  }
  return library;
}

export async function renameLibrary(
  id: string,
  name: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Library> {
  const display = cleanText(name);
  if (!display) throw new Error('Library name is required.');
  const normalisedName = normaliseNameKey(display);
  let updated: Library | undefined;
  await database.transaction('rw', database.libraries, async () => {
    const existing = await database.libraries.get(id);
    if (!existing) throw new Error('Library not found.');
    const clash = await database.libraries
      .where('normalisedName')
      .equals(normalisedName)
      .first();
    if (clash && clash.id !== id) {
      throw new Error('A library with that name already exists.');
    }
    updated = { ...existing, name: display, normalisedName, updatedAt: Date.now() };
    await database.libraries.put(updated);
  });
  if (!updated) throw new Error('Library not found.');
  return updated;
}

export async function updateCustomLibrary(
  id: string,
  patch: { name?: string; description?: string; builtinType?: string },
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Library> {
  let updated: Library | undefined;
  await database.transaction(
    'rw',
    [database.libraries, database.items],
    async () => {
      const existing = await database.libraries.get(id);
      if (!existing) throw new Error('Library not found.');
      if (existing.kind === 'builtin') {
        throw new Error('Built-in libraries can only be renamed or hidden.');
      }

      const nextName =
        patch.name !== undefined ? cleanText(patch.name) : existing.name;
      if (!nextName) throw new Error('Library name is required.');
      const normalisedName = normaliseNameKey(nextName);
      if (normalisedName !== existing.normalisedName) {
        const clash = await database.libraries
          .where('normalisedName')
          .equals(normalisedName)
          .first();
        if (clash && clash.id !== id) {
          throw new Error('A library with that name already exists.');
        }
      }

      const nextBuiltinType =
        patch.builtinType !== undefined
          ? validateAssociatedType(patch.builtinType)
          : existing.builtinType;
      const nextDescription =
        patch.description !== undefined
          ? cleanText(patch.description)
          : existing.description;

      if (nextBuiltinType !== existing.builtinType) {
        const seriesCompatible =
          nextBuiltinType === 'tv-series' || nextBuiltinType === 'anime';
        const assignedItems = await database.items
          .where('libraryId')
          .equals(id)
          .toArray();
        if (
          !seriesCompatible &&
          assignedItems.some((item) => Boolean(item.seriesId))
        ) {
          throw new Error(
            'Move or detach series items before changing this library to a non-series classification.',
          );
        }
        const now = Date.now();
        for (const item of assignedItems) {
          await database.items.update(item.id, {
            contentType: nextBuiltinType,
            updatedAt: now,
          });
        }
      }

      updated = {
        ...existing,
        name: nextName,
        normalisedName,
        builtinType: nextBuiltinType,
        description: nextDescription,
        updatedAt: Date.now(),
      };
      await database.libraries.put(updated);
    },
  );
  if (!updated) throw new Error('Library not found.');
  return updated;
}

export async function reorderLibraries(
  orderedIds: string[],
  database: PersonalLibraryDatabase = defaultDb,
): Promise<void> {
  await database.transaction('rw', database.libraries, async () => {
    const all = await database.libraries.toArray();
    const byId = new Map(all.map((library) => [library.id, library]));
    const seen = new Set<string>();
    const ordered: Library[] = [];
    for (const id of orderedIds) {
      const library = byId.get(id);
      if (library && !seen.has(id)) {
        seen.add(id);
        ordered.push(library);
      }
    }
    const remaining = all
      .filter((library) => !seen.has(library.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    const finalOrder = [...ordered, ...remaining];
    const now = Date.now();
    for (let index = 0; index < finalOrder.length; index += 1) {
      const library = finalOrder[index];
      if (library.sortOrder !== index) {
        await database.libraries.update(library.id, {
          sortOrder: index,
          updatedAt: now,
        });
      }
    }
  });
}

/**
 * Hide/restore a library in navigation. Built-ins are hidden (never
 * physically deleted) so their items/classifications stay intact;
 * Uncategorized can never be hidden.
 */
export async function setLibraryVisible(
  id: string,
  visible: boolean,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Library> {
  if (id === UNCATEGORIZED_LIBRARY_ID && !visible) {
    throw new Error('Uncategorized cannot be hidden.');
  }
  let updated: Library | undefined;
  await database.transaction('rw', database.libraries, async () => {
    const existing = await database.libraries.get(id);
    if (!existing) throw new Error('Library not found.');
    updated = { ...existing, visible, updatedAt: Date.now() };
    await database.libraries.put(updated);
  });
  if (!updated) throw new Error('Library not found.');
  return updated;
}

/**
 * Delete a custom library by moving every assigned item to an explicit
 * destination (another library or Uncategorized). Items are never deleted.
 * Built-in libraries use setLibraryVisible(false) instead.
 */
export async function deleteCustomLibrary(
  id: string,
  destinationLibraryId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<number> {
  if (!destinationLibraryId) throw new Error('Choose a destination library.');
  if (destinationLibraryId === id) {
    throw new Error('Choose a different destination library.');
  }
  let moved = 0;
  await database.transaction(
    'rw',
    [database.libraries, database.items, database.savedViews],
    async () => {
      const library = await database.libraries.get(id);
      if (!library) throw new Error('Library not found.');
      if (library.kind === 'builtin') {
        throw new Error('Built-in libraries can be hidden, not deleted.');
      }
      const destination = await database.libraries.get(destinationLibraryId);
      if (!destination) throw new Error('Destination library not found.');
      const items = await database.items.where('libraryId').equals(id).toArray();
      const now = Date.now();
      for (const item of items) {
        await database.items.update(item.id, {
          libraryId: destination.id,
          contentType: destination.builtinType,
          updatedAt: now,
        });
        moved += 1;
      }
      // Strip stale libraryId filter references from saved views.
      const views = await database.savedViews.toArray();
      for (const view of views) {
        if (view.filters.libraryId === id) {
          const filters = { ...view.filters };
          delete filters.libraryId;
          await database.savedViews.put({
            ...view,
            filters,
            updatedAt: now,
          });
        }
      }
      await database.libraries.delete(id);
    },
  );
  return moved;
}

export interface LibraryWithCount extends Library {
  itemCount: number;
}

export async function listLibrariesWithCounts(
  database: PersonalLibraryDatabase = defaultDb,
  includeHidden = false,
): Promise<LibraryWithCount[]> {
  const libraries = await listLibraries(database, includeHidden);
  const withCounts: LibraryWithCount[] = [];
  for (const library of libraries) {
    const itemCount = await database.items
      .where('libraryId')
      .equals(library.id)
      .count();
    withCounts.push({ ...library, itemCount });
  }
  return withCounts;
}

export function libraryEffectiveType(library: Library | undefined): ContentType {
  return library?.builtinType ?? 'bookmark';
}
