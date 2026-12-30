import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type PersonalLibraryDatabase } from '../../db/database';
import { ensureDefaultLibrariesAndViews } from '../../db/services/libraries';
import { saveItem } from '../../db/services/items';
import { createCollection, setItemCollection } from '../../db/services/collections';
import { assignTagByName } from '../../db/services/tags';
import { attachItemToSeries, createSeries } from '../../db/services/series';
import { escapeCsvCell, exportLibraryCsv } from './csv';

let testDb: PersonalLibraryDatabase;
beforeEach(async () => {
  testDb = createDatabase(`pvl-csv-${crypto.randomUUID()}`);
  await ensureDefaultLibrariesAndViews(testDb);
});
afterEach(async () => {
  testDb.close();
  await testDb.delete();
});

describe('CSV export', () => {
  it('escapes commas, quotes, CR/LF newlines, and Unicode per RFC-4180', () => {
    expect(escapeCsvCell('hello')).toBe('hello');
    expect(escapeCsvCell('a, b')).toBe('"a, b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell('日本語')).toBe('日本語');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('exports UTF-8 BOM, CRLF rows, joined multi-values, library name, and series metadata', async () => {
    const item = await saveItem(
      {
        originalUrl: 'https://example.com/csv-1',
        title: 'Title, "Quoted"',
        contentTypeHint: 'anime',
      },
      testDb,
    );
    // Write a raw multiline note directly to verify RFC-4180 newline quoting
    // (saveItem collapses whitespace via cleanText).
    await testDb.items.update(item.itemId, { notes: 'First line\nSecond line — café' });
    await assignTagByName(item.itemId, 'Shonen', 'manual', testDb);
    await assignTagByName(item.itemId, 'Action', 'manual', testDb);
    const colA = await createCollection('Favorites', testDb);
    const colB = await createCollection('Best 2026', testDb);
    await setItemCollection(item.itemId, colA.id, true, testDb);
    await setItemCollection(item.itemId, colB.id, true, testDb);
    const series = await createSeries({ title: 'My Show', contentType: 'anime' }, testDb);
    await attachItemToSeries(item.itemId, series.id, { seasonNumber: 2, episodeNumber: 5 }, testDb);

    const csv = await exportLibraryCsv(testDb);
    expect(csv.startsWith('\uFEFFid,title,url,')).toBe(true);
    expect(csv).toContain('\r\n');
    expect(csv).toContain('"Title, ""Quoted"""');
    expect(csv).toContain('Anime');
    expect(csv).toContain('Action; Shonen');
    expect(csv).toContain('Best 2026; Favorites');
    expect(csv).toContain('My Show,2,5');
    expect(csv).toContain('"First line\nSecond line — café"');
  });
});
