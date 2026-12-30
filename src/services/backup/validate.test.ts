import { describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, CURRENT_BACKUP_VERSION } from '../../types/backup';
import { validateBackupJson } from './validate';

const NOW = '2026-12-30T10:00:00.000Z';

function baseV2() {
  return {
    format: BACKUP_FORMAT,
    version: CURRENT_BACKUP_VERSION,
    exportedAt: NOW,
    data: {
      libraries: [
        {
          id: 'library-video',
          name: 'Videos',
          normalisedName: 'videos',
          kind: 'builtin',
          builtinType: 'video',
          visible: true,
          sortOrder: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      savedViews: [
        {
          id: 'view-recent',
          name: 'Recently Saved',
          normalisedName: 'recently saved',
          kind: 'system',
          builtinKey: 'recent',
          visible: true,
          filters: { sort: 'recently-added' },
          sortOrder: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      collections: [
        {
          id: 'col-1',
          name: 'Learning',
          normalisedName: 'learning',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      tags: [
        {
          id: 'tag-1',
          name: 'Python',
          normalisedName: 'python',
          createdAt: NOW,
        },
      ],
      series: [
        {
          id: 'series-1',
          title: 'Show',
          contentType: 'tv-series',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      items: [
        {
          id: 'item-1',
          originalUrl: 'https://www.youtube.com/watch?v=abc12345&t=12',
          normalisedUrl: 'https://tampered.example.com/should-be-ignored',
          title: 'Episode 1',
          sourceKey: 'youtube',
          sourceName: 'YouTube',
          sourceHostname: 'youtube.com',
          contentType: 'video',
          libraryId: 'library-video',
          watchStatus: 'want-to-watch',
          isArchived: false,
          seriesId: 'series-1',
          seasonNumber: 1,
          episodeNumber: 1,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      itemTags: [{ itemId: 'item-1', tagId: 'tag-1', origin: 'manual', createdAt: NOW }],
      itemCollections: [{ itemId: 'item-1', collectionId: 'col-1', createdAt: NOW }],
      preferences: {
        id: 'preferences',
        viewMode: 'grid',
        defaultSort: 'created-desc',
        smartTagsEnabled: true,
        cardSize: 'medium',
        maxColumns: 4,
        createdAt: NOW,
        updatedAt: NOW,
      },
    },
  };
}

describe('validateBackupJson', () => {
  it('accepts a valid v2 backup and recomputes normalisedUrl', () => {
    const result = validateBackupJson(JSON.stringify(baseV2()));
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.data?.items[0]?.normalisedUrl).toBe(
      'https://youtube.com/watch?v=abc12345',
    );
  });

  it('accepts a legacy v1 backup and seeds built-in libraries and views', () => {
    const v1 = {
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: NOW,
      data: {
        collections: [],
        tags: [],
        series: [],
        itemTags: [],
        itemCollections: [],
        preferences: null,
        items: [
          {
            id: 'legacy-1',
            originalUrl: 'https://example.com/video',
            title: 'Legacy',
            sourceKey: 'example.com',
            sourceName: 'Example',
            sourceHostname: 'example.com',
            contentType: 'movie',
            watchStatus: 'completed',
            isArchived: false,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    };
    const result = validateBackupJson(JSON.stringify(v1));
    expect(result.valid).toBe(true);
    expect(result.data?.sourceVersion).toBe(1);
    expect(result.data?.libraries.length).toBeGreaterThanOrEqual(7);
    expect(result.data?.items[0]?.libraryId).toBe('library-movie');
    expect(result.warnings.some((w) => /Legacy v1/.test(w))).toBe(true);
  });

  it('rejects malformed JSON, wrong format, bad versions, and invalid preferences', () => {
    expect(validateBackupJson('{bad json').valid).toBe(false);
    expect(validateBackupJson('[]').valid).toBe(false);

    const wrongFormat = { ...baseV2(), format: 'other-format' };
    expect(validateBackupJson(JSON.stringify(wrongFormat)).valid).toBe(false);

    const newerVersion = { ...baseV2(), version: 99 };
    expect(
      validateBackupJson(JSON.stringify(newerVersion)).errors.join(' '),
    ).toMatch(/newer version/);

    const zeroVersion = { ...baseV2(), version: 0 };
    expect(validateBackupJson(JSON.stringify(zeroVersion)).valid).toBe(false);

    const arrayPrefs = baseV2();
    (arrayPrefs.data as Record<string, unknown>).preferences = [];
    expect(
      validateBackupJson(JSON.stringify(arrayPrefs)).errors.join(' '),
    ).toMatch(/not an array/);
  });

  it('rejects unsafe URLs, invalid enums, and negative integers', () => {
    const bad = baseV2();
    bad.data.items[0]!.originalUrl = 'javascript:alert(1)';
    bad.data.items[0]!.watchStatus = 'invalid' as never;
    bad.data.items[0]!.seasonNumber = -1;
    const result = validateBackupJson(JSON.stringify(bad));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/http\/https/);
    expect(result.errors.join(' ')).toMatch(/watchStatus/);
    expect(result.errors.join(' ')).toMatch(/seasonNumber/);
  });

  it('enforces the full relationship-validation matrix', () => {
    // 1. Duplicate IDs
    const dupId = baseV2();
    dupId.data.tags.push({ ...dupId.data.tags[0]!, name: 'JS', normalisedName: 'js' });
    expect(validateBackupJson(JSON.stringify(dupId)).errors.join(' ')).toMatch(/duplicate id/);

    // Duplicate normalisedName
    const dupName = baseV2();
    dupName.data.collections.push({
      id: 'col-2',
      name: 'LEARNING',
      normalisedName: 'learning',
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(validateBackupJson(JSON.stringify(dupName)).errors.join(' ')).toMatch(/normalisedName/);

    // 2. Dangling itemTags
    const badTag = baseV2();
    badTag.data.itemTags.push({ itemId: 'item-1', tagId: 'missing-tag', origin: 'manual', createdAt: NOW });
    expect(validateBackupJson(JSON.stringify(badTag)).errors.join(' ')).toMatch(/unknown tagId/);

    // 3. Dangling itemCollections
    const badCol = baseV2();
    badCol.data.itemCollections.push({ itemId: 'missing-item', collectionId: 'col-1', createdAt: NOW });
    expect(validateBackupJson(JSON.stringify(badCol)).errors.join(' ')).toMatch(/unknown itemId/);

    // 4. Dangling seriesId
    const badSeries = baseV2();
    badSeries.data.items[0]!.seriesId = 'missing-series';
    expect(validateBackupJson(JSON.stringify(badSeries)).errors.join(' ')).toMatch(/unknown seriesId/);

    // 5. Dangling libraryId
    const badLib = baseV2();
    badLib.data.items[0]!.libraryId = 'missing-library';
    expect(validateBackupJson(JSON.stringify(badLib)).errors.join(' ')).toMatch(/unknown libraryId/);

    // 6. Orphan episode fields without seriesId
    const orphanEp = baseV2();
    delete (orphanEp.data.items[0] as Record<string, unknown>).seriesId;
    expect(validateBackupJson(JSON.stringify(orphanEp)).errors.join(' ')).toMatch(/require a seriesId/);
  });

  it('warns on duplicate recomputed URLs within the backup file', () => {
    const dupUrl = baseV2();
    dupUrl.data.items.push({
      ...dupUrl.data.items[0]!,
      id: 'item-2',
      originalUrl: 'https://youtu.be/abc12345',
    });
    const result = validateBackupJson(JSON.stringify(dupUrl));
    expect(result.valid).toBe(true);
    expect(result.data?.duplicateItemUrlsInFile).toEqual([
      'https://youtube.com/watch?v=abc12345',
    ]);
    expect(result.warnings.join(' ')).toMatch(/duplicate URL/i);
  });
});
