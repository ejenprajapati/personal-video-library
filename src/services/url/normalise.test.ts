import { describe, expect, it } from 'vitest';
import { normaliseUrl } from './normalise';

describe('normaliseUrl (Phase 1 generic steps)', () => {
  it('removes generic tracking params and sorts the rest', () => {
    expect(
      normaliseUrl('https://example.com/watch?episode=2&utm_source=x&WATCH=1&fbclid=abc'),
    ).toBe('https://example.com/watch?WATCH=1&episode=2');
  });

  it('preserves si and other meaningful params on unrelated sites', () => {
    const key = normaliseUrl('https://example.com/play?si=session-123&episode=2');
    expect(key).toContain('si=session-123');
    expect(key).toContain('episode=2');
  });

  it('treats http/https, www, default port, and trailing slash as equal', () => {
    const a = normaliseUrl('http://www.example.com:80/watch/?b=1&a=2');
    const b = normaliseUrl('https://example.com/watch?a=2&b=1');
    expect(a).toBe(b);
  });

  it('keeps path case and percent-escapes intact', () => {
    expect(normaliseUrl('https://example.com/Watch/%2FPath')).toBe(
      'https://example.com/Watch/%2FPath',
    );
  });

  it('drops plain fragments but keeps route-like fragments', () => {
    expect(normaliseUrl('https://example.com/watch?v=1#t=30s')).toBe(
      'https://example.com/watch?v=1',
    );
    expect(normaliseUrl('https://app.example.com/#/watch/42')).toBe(
      'https://app.example.com/#/watch/42',
    );
  });

  it('keeps different identity params distinct', () => {
    expect(normaliseUrl('https://example.com/play?episode=1')).not.toBe(
      normaliseUrl('https://example.com/play?episode=2'),
    );
  });
});

describe('normaliseUrl YouTube provider canonicalisation (Phase 2)', () => {
  const CANONICAL = 'https://youtube.com/watch?v=abc123_-X';

  it('collapses watch/shorts/live/youtu.be forms of one video ID', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=abc123_-X',
      'https://m.youtube.com/watch?v=abc123_-X&feature=share',
      'https://www.youtube.com/shorts/abc123_-X',
      'https://www.youtube.com/live/abc123_-X?si=live-share',
      'https://youtu.be/abc123_-X?si=share-token&t=42',
    ]) {
      expect(normaliseUrl(url)).toBe(CANONICAL);
    }
  });

  it('drops YouTube si/t only on YouTube hosts (si preserved elsewhere)', () => {
    expect(normaliseUrl('https://example.com/watch?si=keepme&v=1')).toContain('si=keepme');
    expect(normaliseUrl('https://vimeo.com/123?si=keepme')).toContain('si=keepme');
  });

  it('never merges different YouTube video IDs', () => {
    expect(normaliseUrl('https://youtu.be/aaa111')).not.toBe(
      normaliseUrl('https://www.youtube.com/watch?v=bbb222'),
    );
  });

  it('leaves non-video YouTube URLs to generic normalisation', () => {
    expect(normaliseUrl('https://www.youtube.com/playlist?list=PL1&utm_source=x')).toBe(
      'https://youtube.com/playlist?list=PL1',
    );
  });
});
