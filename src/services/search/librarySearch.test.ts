import { describe, expect, it } from 'vitest';
import {
  applyLibraryFilters,
  executeLibrarySearch,
  searchDocumentIds,
  sortSearchContexts,
  toSearchDocument,
  buildLibrarySearchIndex,
} from './librarySearch';
import type { SearchItemContext } from './types';

function context(id: string, overrides: Partial<SearchItemContext['item']> = {}): SearchItemContext {
  return {
    item: {
      id,
      originalUrl: `https://example.com/${id}`,
      normalisedUrl: `https://example.com/${id}`,
      title: overrides.title ?? `Video ${id}`,
      description: overrides.description,
      creator: overrides.creator,
      sourceKey: overrides.sourceKey ?? 'example.com',
      sourceName: overrides.sourceName ?? 'Example',
      sourceHostname: 'example.com',
      contentType: overrides.contentType ?? 'video',
      libraryId:
        overrides.libraryId ??
        `library-${overrides.contentType === 'other' ? 'bookmark' : (overrides.contentType ?? 'video')}`,
      watchStatus: overrides.watchStatus ?? 'want-to-watch',
      isArchived: overrides.isArchived ?? false,
      createdAt: overrides.createdAt ?? 100,
      updatedAt: overrides.updatedAt ?? 100,
      ...overrides,
    },
    tagNames: overrides.title?.includes('Python') ? ['Python', 'Tutorial'] : [],
    tagIds: overrides.title?.includes('Python') ? ['tag-python'] : [],
    collectionNames: ['Learning'],
    collectionIds: ['col-learning'],
    seriesName: overrides.title?.includes('Episode') ? 'Example Series' : undefined,
  };
}

describe('library search', () => {
  it('matches title, tags and partial/case-insensitive text', () => {
    const a = context('a', { title: 'Python Django Tutorial' });
    const b = context('b', { title: 'Cooking Pasta', description: 'Learn a recipe' });
    const contexts = [a, b];
    const documents = contexts.map(toSearchDocument);
    const index = buildLibrarySearchIndex(documents);
    expect(searchDocumentIds(index, 'python')).toEqual(['a']);
    expect(searchDocumentIds(index, 'TUTOR')).toEqual(['a']);
    expect(searchDocumentIds(index, 'recipe')).toEqual(['b']);
  });

  it('combines source/type/collection/tag/status/archive/date filters with AND semantics', () => {
    const a = context('a', {
      title: 'Python',
      sourceKey: 'youtube',
      contentType: 'playlist',
      watchStatus: 'completed',
      isArchived: false,
      createdAt: 500,
      updatedAt: 600,
    });
    const b = context('b', { watchStatus: 'watching', createdAt: 100 });
    const contexts = [a, b];
    expect(applyLibraryFilters(contexts, { sourceKey: 'youtube' })).toEqual([a]);
    expect(applyLibraryFilters(contexts, {
      contentType: 'playlist',
      collectionId: 'col-learning',
      tagId: 'tag-python',
      watchStatus: 'completed',
      archived: false,
      dateFrom: 400,
      dateTo: 600,
    })).toEqual([a]);
  });

  it('sorts recently/oldest/alphabetical/recently-updated', () => {
    const old = context('old', { title: 'Zebra', createdAt: 100, updatedAt: 900 });
    const newItem = context('new', { title: 'Alpha', createdAt: 500, updatedAt: 700 });
    const contexts = [old, newItem];
    expect(sortSearchContexts(contexts, 'recently-added').map((c) => c.item.id)).toEqual(['new', 'old']);
    expect(sortSearchContexts(contexts, 'oldest-added').map((c) => c.item.id)).toEqual(['old', 'new']);
    expect(sortSearchContexts(contexts, 'alphabetical').map((c) => c.item.id)).toEqual(['new', 'old']);
    expect(sortSearchContexts(contexts, 'recently-updated').map((c) => c.item.id)).toEqual(['old', 'new']);
  });

  it('handles a realistically large snapshot without losing ranking or context', () => {
    const contexts = Array.from({ length: 5000 }, (_, index) =>
      context(`large-${index}`, {
        title: index % 100 === 0 ? `Python Tutorial ${index}` : `Video ${index}`,
        createdAt: index,
        updatedAt: index,
      }),
    );
    const documents = contexts.map(toSearchDocument);
    const results = executeLibrarySearch(
      contexts,
      documents,
      'python tutorial',
      {},
      'recently-added',
    );
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(50);
  });

  it('search pipeline composes search, filters and sorting', () => {
    const contexts = [
      context('a', { title: 'Python Django', sourceKey: 'youtube', createdAt: 500 }),
      context('b', { title: 'Python Cooking', sourceKey: 'example.com', createdAt: 600 }),
    ];
    const results = executeLibrarySearch(
      contexts,
      contexts.map(toSearchDocument),
      'python',
      { sourceKey: 'youtube' },
      'recently-added',
    );
    expect(results.map((item) => item.id)).toEqual(['a']);
  });

  it('filters strictly by primary libraryId and matches custom library names', () => {
    const customLibrary = {
      id: 'custom-tutorials',
      name: 'Programming Tutorials',
      normalisedName: 'programming tutorials',
      kind: 'custom' as const,
      builtinType: 'video' as const,
      visible: true,
      sortOrder: 10,
      createdAt: 1,
      updatedAt: 1,
    };
    const inCustom = {
      ...context('custom', {
        title: 'Async Patterns',
        contentType: 'video',
        libraryId: customLibrary.id,
      }),
      library: customLibrary,
    };
    const inBuiltin = context('builtin', {
      title: 'General Clip',
      contentType: 'video',
      libraryId: 'library-video',
    });
    const contexts = [inCustom, inBuiltin];

    expect(
      applyLibraryFilters(contexts, { libraryId: customLibrary.id }).map((c) => c.item.id),
    ).toEqual(['custom']);
    expect(
      applyLibraryFilters(contexts, { libraryId: 'library-video' }).map((c) => c.item.id),
    ).toEqual(['builtin']);

    const index = buildLibrarySearchIndex(contexts.map(toSearchDocument));
    expect(searchDocumentIds(index, 'Programming Tutorials')).toEqual(['custom']);
  });
});
