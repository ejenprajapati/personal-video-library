import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import type { SavedItem, Series } from '../../types/entities';
import { sortEpisodes } from '../../services/series/progress';
import { createId } from '../../utils/id';
import { cleanText } from '../../utils/text';
import { parseHttpUrl } from '../../utils/url';

/**
 * Series and episode membership (DATABASE_SCHEMA §4.5, SPEC FR-19–22).
 * An episode is a SavedItem with seriesId set (at most one series in v1).
 * Deleting a series detaches episodes — they become standalone items and
 * are never deleted. Manual linking is always possible; nothing here
 * groups items by title similarity.
 */

export type SeriesContentType = 'tv-series' | 'anime';

export interface CreateSeriesInput {
  title: string;
  thumbnailUrl?: string;
  description?: string;
  sourceKey?: string;
  sourceName?: string;
  sourceHostname?: string;
  contentType?: SeriesContentType;
}

export interface UpdateSeriesPatch {
  title?: string;
  thumbnailUrl?: string;
  description?: string;
  contentType?: SeriesContentType;
}

function sanitiseThumbnail(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return parseHttpUrl(value) ? value.trim() : undefined;
}

function validateEpisodeNumber(value: number | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a whole number >= 0.`);
  }
  return value;
}

export async function createSeries(
  input: CreateSeriesInput,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Series> {
  const title = cleanText(input.title);
  if (!title) throw new Error('Series title is required.');
  const series: Series = {
    id: createId(),
    title,
    thumbnailUrl: sanitiseThumbnail(input.thumbnailUrl),
    description: cleanText(input.description),
    sourceKey: cleanText(input.sourceKey),
    sourceName: cleanText(input.sourceName),
    sourceHostname: cleanText(input.sourceHostname),
    contentType: input.contentType ?? 'tv-series',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await database.series.add(series);
  return series;
}

export async function updateSeries(
  id: string,
  patch: UpdateSeriesPatch,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Series> {
  let updated: Series | undefined;
  await database.transaction('rw', database.series, async () => {
    const existing = await database.series.get(id);
    if (!existing) throw new Error('Series not found.');
    const title =
      patch.title !== undefined ? (cleanText(patch.title) ?? existing.title) : existing.title;
    updated = {
      ...existing,
      title,
      thumbnailUrl:
        patch.thumbnailUrl !== undefined
          ? sanitiseThumbnail(patch.thumbnailUrl)
          : existing.thumbnailUrl,
      description:
        patch.description !== undefined ? cleanText(patch.description) : existing.description,
      contentType: patch.contentType ?? existing.contentType,
      updatedAt: Date.now(),
    };
    await database.series.put(updated);
  });
  if (!updated) throw new Error('Series not found.');
  return updated;
}

/** Deletes the series and detaches its episodes (items survive standalone). */
export async function deleteSeries(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<boolean> {
  let existed = false;
  await database.transaction('rw', [database.series, database.items], async () => {
    existed = (await database.series.get(id)) !== undefined;
    const episodes = await database.items.where('seriesId').equals(id).toArray();
    for (const episode of episodes) {
      await database.items.put({
        ...episode,
        seriesId: undefined,
        seasonNumber: undefined,
        episodeNumber: undefined,
        updatedAt: Date.now(),
      });
    }
    await database.series.delete(id);
  });
  return existed;
}

export async function getSeries(
  id: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Series | undefined> {
  return database.series.get(id);
}

export async function listSeries(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Series[]> {
  return database.series.orderBy('title').toArray();
}

export interface AttachEpisodeInput {
  seasonNumber?: number;
  episodeNumber?: number;
}

/**
 * Attach an item to a series (or detach with seriesId = null). Episode
 * fields cannot exist without a series: detach clears all three together.
 */
export async function attachItemToSeries(
  itemId: string,
  seriesId: string | null,
  input: AttachEpisodeInput = {},
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem> {
  const seasonNumber = validateEpisodeNumber(input.seasonNumber, 'Season number');
  const episodeNumber = validateEpisodeNumber(input.episodeNumber, 'Episode number');
  let updated: SavedItem | undefined;
  await database.transaction('rw', [database.items, database.series], async () => {
    const item = await database.items.get(itemId);
    if (!item) throw new Error('Saved item not found.');
    if (seriesId !== null) {
      const series = await database.series.get(seriesId);
      if (!series) throw new Error('Series not found.');
    }
    updated = {
      ...item,
      seriesId: seriesId ?? undefined,
      seasonNumber: seriesId === null ? undefined : seasonNumber,
      episodeNumber: seriesId === null ? undefined : episodeNumber,
      updatedAt: Date.now(),
    };
    await database.items.put(updated);
  });
  if (!updated) throw new Error('Saved item not found.');
  return updated;
}

export async function seriesEpisodes(
  seriesId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem[]> {
  const episodes = await database.items.where('seriesId').equals(seriesId).toArray();
  return sortEpisodes(episodes);
}

/** Create a series from an item's own metadata and attach it as episode 1-ish. */
export async function createSeriesFromItem(
  itemId: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<Series> {
  const item = await database.items.get(itemId);
  if (!item) throw new Error('Saved item not found.');
  const series = await createSeries(
    {
      title: item.title,
      thumbnailUrl: item.thumbnailUrl,
      sourceKey: item.sourceKey,
      sourceName: item.sourceName,
      sourceHostname: item.sourceHostname,
      contentType: item.contentType === 'anime' ? 'anime' : 'tv-series',
    },
    database,
  );
  await attachItemToSeries(itemId, series.id, {}, database);
  return series;
}
