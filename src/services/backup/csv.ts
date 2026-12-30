import { db as defaultDb, type PersonalLibraryDatabase } from '../../db/database';

/**
 * RFC-4180 CSV inventory export (DATABASE_SCHEMA §8.5).
 * UTF-8 BOM prefix + CRLF row endings for spreadsheet compatibility.
 * Multi-value fields (tags, collections) are joined with "; ".
 */

const CSV_HEADERS = [
  'id',
  'title',
  'url',
  'source_key',
  'source_name',
  'source_hostname',
  'creator',
  'duration_seconds',
  'content_type',
  'library_name',
  'description',
  'thumbnail_url',
  'tags',
  'collections',
  'watch_status',
  'is_archived',
  'series_title',
  'season_number',
  'episode_number',
  'notes',
  'date_saved',
  'date_updated',
] as const;

export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export async function exportLibraryCsv(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<string> {
  const rows = await database.transaction(
    'r',
    [
      database.items,
      database.tags,
      database.itemTags,
      database.collections,
      database.itemCollections,
      database.series,
      database.libraries,
    ],
    async () => {
      const [items, tags, itemTags, collections, itemCollections, series, libraries] =
        await Promise.all([
          database.items.toArray(),
          database.tags.toArray(),
          database.itemTags.toArray(),
          database.collections.toArray(),
          database.itemCollections.toArray(),
          database.series.toArray(),
          database.libraries.toArray(),
        ]);

      const tagById = new Map(tags.map((row) => [row.id, row.name]));
      const collectionById = new Map(collections.map((row) => [row.id, row.name]));
      const seriesById = new Map(series.map((row) => [row.id, row.title]));
      const libraryById = new Map(libraries.map((row) => [row.id, row.name]));

      const tagsByItem = new Map<string, string[]>();
      for (const row of itemTags) {
        const name = tagById.get(row.tagId);
        if (!name) continue;
        const list = tagsByItem.get(row.itemId) ?? [];
        list.push(name);
        tagsByItem.set(row.itemId, list);
      }

      const collectionsByItem = new Map<string, string[]>();
      for (const row of itemCollections) {
        const name = collectionById.get(row.collectionId);
        if (!name) continue;
        const list = collectionsByItem.get(row.itemId) ?? [];
        list.push(name);
        collectionsByItem.set(row.itemId, list);
      }

      items.sort(
        (a, b) =>
          b.createdAt - a.createdAt ||
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
      );

      return items.map((item) => [
        item.id,
        item.title,
        item.originalUrl,
        item.sourceKey,
        item.sourceName,
        item.sourceHostname,
        item.creator,
        item.durationSeconds,
        item.contentType,
        libraryById.get(item.libraryId),
        item.description,
        item.thumbnailUrl,
        (tagsByItem.get(item.id) ?? []).sort((a, b) => a.localeCompare(b)).join('; '),
        (collectionsByItem.get(item.id) ?? []).sort((a, b) => a.localeCompare(b)).join('; '),
        item.watchStatus,
        item.isArchived,
        item.seriesId ? seriesById.get(item.seriesId) : undefined,
        item.seasonNumber,
        item.episodeNumber,
        item.notes,
        new Date(item.createdAt).toISOString(),
        new Date(item.updatedAt).toISOString(),
      ]);
    },
  );

  const lines = [
    CSV_HEADERS.join(','),
    ...rows.map((cells) => cells.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}
