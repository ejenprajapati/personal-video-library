import type { SavedItem, WatchStatus } from '../../types/entities';

/**
 * Series progress is COMPUTED from episode watch statuses, never stored
 * as truth (SPEC §11). Pure functions — unit-tested directly.
 */

export interface SeriesProgress {
  total: number;
  completed: number;
  watching: number;
  skipped: number;
  wantToWatch: number;
  /** Completed / total as a 0..1 fraction (0 when there are no episodes). */
  fraction: number;
  /** Display state derived from episode statuses. */
  state: WatchStatus;
}

export function computeSeriesProgress(episodes: SavedItem[]): SeriesProgress {
  let completed = 0;
  let watching = 0;
  let skipped = 0;
  let wantToWatch = 0;
  for (const episode of episodes) {
    if (episode.watchStatus === 'completed') completed += 1;
    else if (episode.watchStatus === 'watching') watching += 1;
    else if (episode.watchStatus === 'skipped') skipped += 1;
    else wantToWatch += 1;
  }
  const total = episodes.length;
  let state: WatchStatus = 'want-to-watch';
  if (total > 0 && completed === total) state = 'completed';
  else if (watching > 0 || (completed > 0 && completed < total)) state = 'watching';
  return {
    total,
    completed,
    watching,
    skipped,
    wantToWatch,
    fraction: total > 0 ? completed / total : 0,
    state,
  };
}

/** Episode ordering inside a series: season, then episode, then saved date.
 * Missing numbers sort last (never guessed from titles). */
export function compareEpisodes(a: SavedItem, b: SavedItem): number {
  const seasonDiff = compareNullableNumber(a.seasonNumber, b.seasonNumber);
  if (seasonDiff !== 0) return seasonDiff;
  const episodeDiff = compareNullableNumber(a.episodeNumber, b.episodeNumber);
  if (episodeDiff !== 0) return episodeDiff;
  return a.createdAt - b.createdAt;
}

function compareNullableNumber(a: number | undefined, b: number | undefined): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  return a - b;
}

export function sortEpisodes(episodes: SavedItem[]): SavedItem[] {
  return [...episodes].sort(compareEpisodes);
}
