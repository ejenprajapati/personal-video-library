import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../database';
import { saveItem, getItem } from './items';
import {
  attachItemToSeries,
  createSeries,
  deleteSeries,
  seriesEpisodes,
} from './series';
import { computeSeriesProgress, sortEpisodes } from '../../services/series/progress';

let testDb: PersonalLibraryDatabase;
beforeEach(() => {
  testDb = createDatabase(`pvl-test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

async function seedEpisode(n: number) {
  const result = await saveItem(
    { originalUrl: `https://example.com/ep/${n}`, title: `Episode ${n}` },
    testDb,
  );
  return result.item;
}

describe('series', () => {
  it('creates series with restricted content types', async () => {
    const series = await createSeries({ title: 'My Show' }, testDb);
    expect(series.contentType).toBe('tv-series');
    const anime = await createSeries(
      { title: 'My Anime', contentType: 'anime' },
      testDb,
    );
    expect(anime.contentType).toBe('anime');
  });

  it('attaches episodes and orders by season/episode with unknowns last', async () => {
    const series = await createSeries({ title: 'Show' }, testDb);
    const ep2 = await seedEpisode(2);
    const ep1 = await seedEpisode(1);
    const special = await seedEpisode(99);
    await attachItemToSeries(ep2.id, series.id, { seasonNumber: 1, episodeNumber: 2 }, testDb);
    await attachItemToSeries(ep1.id, series.id, { seasonNumber: 1, episodeNumber: 1 }, testDb);
    await attachItemToSeries(special.id, series.id, {}, testDb);

    const episodes = await seriesEpisodes(series.id, testDb);
    expect(episodes.map((e) => e.episodeNumber)).toEqual([1, 2, undefined]);
  });

  it('rejects negative episode numbers and unknown series', async () => {
    const series = await createSeries({ title: 'Show' }, testDb);
    const ep = await seedEpisode(1);
    await expect(
      attachItemToSeries(ep.id, series.id, { episodeNumber: -1 }, testDb),
    ).rejects.toThrow(/>= 0/);
    await expect(
      attachItemToSeries(ep.id, 'missing-series', {}, testDb),
    ).rejects.toThrow(/not found/);
  });

  it('detaching clears series and episode fields together; item survives', async () => {
    const series = await createSeries({ title: 'Show' }, testDb);
    const ep = await seedEpisode(1);
    await attachItemToSeries(ep.id, series.id, { seasonNumber: 2, episodeNumber: 5 }, testDb);
    const detached = await attachItemToSeries(ep.id, null, {}, testDb);
    expect(detached.seriesId).toBeUndefined();
    expect(detached.seasonNumber).toBeUndefined();
    expect(detached.episodeNumber).toBeUndefined();
    expect(await getItem(ep.id, testDb)).toBeDefined();
  });

  it('deleting a series detaches episodes instead of deleting them', async () => {
    const series = await createSeries({ title: 'Show' }, testDb);
    const ep = await seedEpisode(1);
    await attachItemToSeries(ep.id, series.id, { seasonNumber: 1, episodeNumber: 1 }, testDb);
    await deleteSeries(series.id, testDb);
    const item = await getItem(ep.id, testDb);
    expect(item).toBeDefined();
    expect(item?.seriesId).toBeUndefined();
  });
});

describe('computeSeriesProgress', () => {
  it('computes counts and derived state', () => {
    const base = (watchStatus: SavedItemStatus): SavedItemLike => ({
      watchStatus,
    });
    type SavedItemStatus = 'want-to-watch' | 'watching' | 'completed' | 'skipped';
    interface SavedItemLike {
      watchStatus: SavedItemStatus;
    }
    const episodes = [
      base('completed'),
      base('completed'),
      base('watching'),
    ] as unknown as Parameters<typeof computeSeriesProgress>[0];
    const progress = computeSeriesProgress(episodes);
    expect(progress).toMatchObject({ total: 3, completed: 2, watching: 1, state: 'watching' });
    expect(progress.fraction).toBeCloseTo(2 / 3);

    const done = computeSeriesProgress(
      [base('completed')] as unknown as Parameters<typeof computeSeriesProgress>[0],
    );
    expect(done.state).toBe('completed');
    expect(computeSeriesProgress([]).state).toBe('want-to-watch');
  });

  it('sortEpisodes puts missing numbers last without title guessing', async () => {
    const a = await seedEpisode(1);
    const b = { ...a, id: 'b', seasonNumber: 1, episodeNumber: 10 };
    const c = { ...a, id: 'c', seasonNumber: undefined, episodeNumber: 1 };
    const sorted = sortEpisodes([c, b, a]);
    // b (S1) first; among season-less items c has episode 1 while a has no
    // episode number at all, so a sorts last.
    expect(sorted.map((e) => e.id)).toEqual([b.id, c.id, a.id]);
  });
});
