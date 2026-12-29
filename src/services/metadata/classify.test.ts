import { describe, expect, it } from 'vitest';
import { classifyContentType } from './classify';

describe('classifyContentType', () => {
  it('prefers structured JSON-LD types', () => {
    expect(
      classifyContentType({
        url: new URL('https://example.com/x'),
        structuredType: 'Movie',
      }),
    ).toBe('movie');
    expect(
      classifyContentType({
        url: new URL('https://example.com/x'),
        structuredType: 'TVSeries',
      }),
    ).toBe('tv-series');
    expect(
      classifyContentType({
        url: new URL('https://example.com/x'),
        structuredType: 'VideoObject',
      }),
    ).toBe('video');
  });

  it('uses og:type next, then YouTube URL patterns', () => {
    expect(
      classifyContentType({
        url: new URL('https://example.com/x'),
        ogType: 'video.movie',
      }),
    ).toBe('movie');
    expect(
      classifyContentType({ url: new URL('https://www.youtube.com/playlist?list=PL1') }),
    ).toBe('playlist');
    expect(
      classifyContentType({ url: new URL('https://www.youtube.com/shorts/abc') }),
    ).toBe('video');
  });

  it('never classifies from the domain alone', () => {
    expect(
      classifyContentType({ url: new URL('https://www.kisskh.me/drama/123') }),
    ).toBe('other');
    expect(
      classifyContentType({
        url: new URL('https://www.kisskh.me/drama/123'),
        hasMediaSignals: true,
      }),
    ).toBe('video');
  });

  it('defaults manual/link saves without signals to other', () => {
    expect(
      classifyContentType({
        url: new URL('https://example.com/some-article'),
        fromPage: false,
        hasMediaSignals: true,
      }),
    ).toBe('other');
  });
});
