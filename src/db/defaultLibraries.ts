import type { Library, SavedView } from '../types/entities';

/**
 * Stable built-in library/view seeds (Phase 3.4.3). Built-in libraries are
 * physical rows with stable IDs so renaming/hiding never rewrites items.
 * `builtinType` is the effective classification a library maps to;
 * `library-uncategorized` is a hidden system fallback (cannot be deleted).
 */

export const UNCATEGORIZED_LIBRARY_ID = 'library-uncategorized';

export function builtinLibraryIdForType(
  type: string | undefined,
): string {
  switch (type) {
    case 'video':
    case 'movie':
    case 'tv-series':
    case 'anime':
    case 'playlist':
      return `library-${type}`;
    case 'bookmark':
    case 'other':
    default:
      return 'library-bookmark';
  }
}

export function builtinLibrarySeeds(now = Date.now()): Library[] {
  const seed = (
    id: string,
    name: string,
    builtinType: Library['builtinType'],
    sortOrder: number,
    visible = true,
  ): Library => ({
    id,
    name,
    normalisedName: name.toLowerCase(),
    kind: 'builtin',
    builtinType,
    visible,
    sortOrder,
    createdAt: now,
    updatedAt: now,
  });
  return [
    seed('library-video', 'Videos', 'video', 0),
    seed('library-movie', 'Movies', 'movie', 1),
    seed('library-tv-series', 'TV Series', 'tv-series', 2),
    seed('library-anime', 'Anime', 'anime', 3),
    seed('library-playlist', 'Playlists', 'playlist', 4),
    seed('library-bookmark', 'Bookmarks', 'bookmark', 5),
    seed(UNCATEGORIZED_LIBRARY_ID, 'Uncategorized', 'bookmark', 6, false),
  ];
}

export function systemSavedViewSeeds(now = Date.now()): SavedView[] {
  const seed = (
    id: string,
    name: string,
    builtinKey: NonNullable<SavedView['builtinKey']>,
    sortOrder: number,
    filters: SavedView['filters'],
  ): SavedView => ({
    id,
    name,
    normalisedName: name.toLowerCase(),
    kind: 'system',
    builtinKey,
    visible: true,
    filters,
    sortOrder,
    createdAt: now,
    updatedAt: now,
  });
  return [
    seed('view-recent', 'Recently Saved', 'recent', 0, { sort: 'recently-added' }),
    seed('view-want-to-watch', 'Want to Watch', 'want-to-watch', 1, {
      watchStatus: 'want-to-watch',
      archived: false,
    }),
    seed('view-watching', 'Watching', 'watching', 2, {
      watchStatus: 'watching',
      archived: false,
    }),
    seed('view-completed', 'Completed', 'completed', 3, {
      watchStatus: 'completed',
      archived: false,
    }),
    seed('view-archived', 'Archived', 'archived', 4, { archived: true }),
  ];
}
