import { describe, expect, it } from 'vitest';
import { extractMetadata, parseIso8601DurationSeconds } from './extract';

function setPage(headHtml: string, title: string, bodyHtml = '') {
  document.head.innerHTML = headHtml;
  document.body.innerHTML = bodyHtml;
  document.title = title;
}

describe('extractMetadata', () => {
  it('prefers JSON-LD over Open Graph and parses ISO-8601 duration', () => {
    setPage(
      `
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'VideoObject',
        name: 'Structured Title',
        description: 'Structured description',
        thumbnailUrl: 'https://img.example.com/thumb.jpg',
        author: { '@type': 'Person', name: 'Ada' },
        duration: 'PT1H2M3S',
      })}</script>
      <meta property="og:title" content="OG Title" />
      <meta property="og:type" content="video.movie" />
      `,
      'Document Title',
    );
    const metadata = extractMetadata(document, 'https://example.com/watch');
    expect(metadata).toMatchObject({
      title: 'Structured Title',
      description: 'Structured description',
      thumbnailUrl: 'https://img.example.com/thumb.jpg',
      creator: 'Ada',
      durationSeconds: 3723,
      contentTypeHint: 'video',
    });
  });

  it('falls back to Open Graph, then document title', () => {
    setPage('<meta property="og:title" content="OG Only" />', 'Doc Title');
    expect(extractMetadata(document, 'https://example.com/a').title).toBe('OG Only');

    setPage('', 'Just The Title');
    expect(extractMetadata(document, 'https://example.com/a').title).toBe('Just The Title');
  });

  it('ignores malformed JSON-LD and unsafe thumbnail URLs', () => {
    setPage(
      `
      <script type="application/ld+json">{not json</script>
      <meta property="og:title" content="Safe Title" />
      <meta property="og:image" content="javascript:alert(1)" />
      `,
      'Doc',
    );
    const metadata = extractMetadata(document, 'https://example.com/a');
    expect(metadata.title).toBe('Safe Title');
    expect(metadata.thumbnailUrl).toBeUndefined();
  });

  it('cleans the YouTube title suffix and hints playlist from URL', () => {
    setPage('<meta property="og:title" content="Some Video - YouTube" />', 'Some Video - YouTube');
    const metadata = extractMetadata(
      document,
      'https://www.youtube.com/playlist?list=PL123',
    );
    expect(metadata.title).toBe('Some Video');
    expect(metadata.contentTypeHint).toBe('playlist');
  });

  it('never throws on an empty document', () => {
    setPage('', '');
    expect(() => extractMetadata(document, 'https://example.com/')).not.toThrow();
  });
});

describe('parseIso8601DurationSeconds', () => {
  it('parses common durations and rejects garbage', () => {
    expect(parseIso8601DurationSeconds('PT45S')).toBe(45);
    expect(parseIso8601DurationSeconds('PT2M')).toBe(120);
    expect(parseIso8601DurationSeconds('P1DT1H')).toBe(90000);
    expect(parseIso8601DurationSeconds('not-a-duration')).toBeUndefined();
  });
});
