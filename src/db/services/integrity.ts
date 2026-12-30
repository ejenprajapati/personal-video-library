import { db as defaultDb, type PersonalLibraryDatabase } from '../database';
import { normaliseUrl } from '../../services/url/normalise';
import { parseHttpUrl } from '../../utils/url';

/**
 * Read-only database integrity report (DATABASE_SCHEMA §7).
 * Never mutates or repairs data — reports inconsistencies for tests,
 * post-import verification, and Phase 5 checks.
 */

export interface IntegrityReport {
  ok: boolean;
  orphanItemTags: Array<{ itemId: string; tagId: string; reason: 'missing-item' | 'missing-tag' }>;
  orphanItemCollections: Array<{
    itemId: string;
    collectionId: string;
    reason: 'missing-item' | 'missing-collection';
  }>;
  danglingSeriesRefs: Array<{ itemId: string; seriesId: string }>;
  danglingLibraryRefs: Array<{ itemId: string; libraryId: string }>;
  orphanEpisodeFields: Array<{ itemId: string }>;
  duplicateNames: {
    collections: string[];
    tags: string[];
    libraries: string[];
    savedViews: string[];
  };
  mismatchedNormalisedUrls: Array<{ itemId: string; stored?: string; expected: string }>;
}

function findDuplicateKeys(values: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    else seen.add(value);
  }
  return [...duplicates].sort();
}

export async function integrityCheck(
  database: PersonalLibraryDatabase = defaultDb,
): Promise<IntegrityReport> {
  return database.transaction(
    'r',
    [
      database.items,
      database.collections,
      database.tags,
      database.series,
      database.itemTags,
      database.itemCollections,
      database.libraries,
      database.savedViews,
    ],
    async () => {
      const [items, collections, tags, series, itemTags, itemCollections, libraries, savedViews] =
        await Promise.all([
          database.items.toArray(),
          database.collections.toArray(),
          database.tags.toArray(),
          database.series.toArray(),
          database.itemTags.toArray(),
          database.itemCollections.toArray(),
          database.libraries.toArray(),
          database.savedViews.toArray(),
        ]);

      const itemIds = new Set(items.map((row) => row.id));
      const collectionIds = new Set(collections.map((row) => row.id));
      const tagIds = new Set(tags.map((row) => row.id));
      const seriesIds = new Set(series.map((row) => row.id));
      const libraryIds = new Set(libraries.map((row) => row.id));

      const orphanItemTags: IntegrityReport['orphanItemTags'] = [];
      for (const row of itemTags) {
        if (!itemIds.has(row.itemId)) {
          orphanItemTags.push({ itemId: row.itemId, tagId: row.tagId, reason: 'missing-item' });
        } else if (!tagIds.has(row.tagId)) {
          orphanItemTags.push({ itemId: row.itemId, tagId: row.tagId, reason: 'missing-tag' });
        }
      }

      const orphanItemCollections: IntegrityReport['orphanItemCollections'] = [];
      for (const row of itemCollections) {
        if (!itemIds.has(row.itemId)) {
          orphanItemCollections.push({
            itemId: row.itemId,
            collectionId: row.collectionId,
            reason: 'missing-item',
          });
        } else if (!collectionIds.has(row.collectionId)) {
          orphanItemCollections.push({
            itemId: row.itemId,
            collectionId: row.collectionId,
            reason: 'missing-collection',
          });
        }
      }

      const danglingSeriesRefs: IntegrityReport['danglingSeriesRefs'] = [];
      const danglingLibraryRefs: IntegrityReport['danglingLibraryRefs'] = [];
      const orphanEpisodeFields: IntegrityReport['orphanEpisodeFields'] = [];
      const mismatchedNormalisedUrls: IntegrityReport['mismatchedNormalisedUrls'] = [];

      for (const item of items) {
        if (item.seriesId && !seriesIds.has(item.seriesId)) {
          danglingSeriesRefs.push({ itemId: item.id, seriesId: item.seriesId });
        }
        if (item.libraryId && !libraryIds.has(item.libraryId)) {
          danglingLibraryRefs.push({ itemId: item.id, libraryId: item.libraryId });
        }
        if (
          !item.seriesId &&
          (item.seasonNumber !== undefined || item.episodeNumber !== undefined)
        ) {
          orphanEpisodeFields.push({ itemId: item.id });
        }
        const parsed = parseHttpUrl(item.originalUrl);
        if (parsed) {
          const expected = normaliseUrl(parsed);
          if (item.normalisedUrl !== expected) {
            mismatchedNormalisedUrls.push({
              itemId: item.id,
              stored: item.normalisedUrl,
              expected,
            });
          }
        }
      }

      const duplicateNames = {
        collections: findDuplicateKeys(collections.map((row) => row.normalisedName)),
        tags: findDuplicateKeys(tags.map((row) => row.normalisedName)),
        libraries: findDuplicateKeys(libraries.map((row) => row.normalisedName)),
        savedViews: findDuplicateKeys(savedViews.map((row) => row.normalisedName)),
      };

      const ok =
        orphanItemTags.length === 0 &&
        orphanItemCollections.length === 0 &&
        danglingSeriesRefs.length === 0 &&
        danglingLibraryRefs.length === 0 &&
        orphanEpisodeFields.length === 0 &&
        duplicateNames.collections.length === 0 &&
        duplicateNames.tags.length === 0 &&
        duplicateNames.libraries.length === 0 &&
        duplicateNames.savedViews.length === 0 &&
        mismatchedNormalisedUrls.length === 0;

      return {
        ok,
        orphanItemTags,
        orphanItemCollections,
        danglingSeriesRefs,
        danglingLibraryRefs,
        orphanEpisodeFields,
        duplicateNames,
        mismatchedNormalisedUrls,
      };
    },
  );
}
