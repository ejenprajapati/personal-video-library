import { describe, expect, it } from 'vitest';
import { classifyContent } from './contentClassification';

describe('content classification engine', () => {
  it('classifies YouTube watch/short/live as video and playlist as playlist', () => {
    expect(classifyContent({ url: new URL('https://www.youtube.com/watch?v=abc'), fromPage: true }).type).toBe('video');
    expect(classifyContent({ url: new URL('https://youtu.be/abc'), fromPage: true }).type).toBe('video');
    expect(classifyContent({ url: new URL('https://youtube.com/shorts/abc'), fromPage: true }).type).toBe('video');
    expect(classifyContent({ url: new URL('https://youtube.com/live/abc'), fromPage: true }).type).toBe('video');
    expect(classifyContent({ url: new URL('https://youtube.com/playlist?list=PL123'), fromPage: true }).type).toBe('playlist');
  });

  it('uses strong JSON-LD types for movies and TV series', () => {
    expect(classifyContent({ url: new URL('https://goplay.example/movie/1'), structuredType: 'Movie', fromPage: true }).type).toBe('movie');
    expect(classifyContent({ url: new URL('https://goplay.example/series/1'), structuredType: 'TVSeries', fromPage: true }).type).toBe('tv-series');
  });

  it('uses provider hints only with provider adapter signals', () => {
    expect(classifyContent({ url: new URL('https://goplay.example/movie/1'), providerHint: 'movie', fromPage: true }).type).toBe('movie');
    expect(classifyContent({ url: new URL('https://kisskh.example/series'), providerHint: 'anime', fromPage: true }).type).toBe('anime');
  });

  it('treats articles, unknowns and Gmail as bookmarks conservatively', () => {
    expect(classifyContent({ url: new URL('https://example.com/article'), title: 'News article', description: 'Public article', fromPage: true }).type).toBe('bookmark');
    expect(classifyContent({ url: new URL('https://mail.google.com/mail/u/0/#inbox/123'), title: 'Gmail', fromPage: true }).type).toBe('bookmark');
    expect(classifyContent({ url: new URL('https://unknown.example/a'), fromPage: false }).type).toBe('bookmark');
  });

  it('reports low confidence when no reliable media signal exists', () => {
    const result = classifyContent({ url: new URL('https://example.com/about'), title: 'About', fromPage: true });
    expect(result.type).toBe('bookmark');
    expect(result.confidence).toBe('low');
  });

  it('detects generic video metadata only as medium confidence', () => {
    const result = classifyContent({
      url: new URL('https://example.com/watch'),
      ogType: 'video.other',
      hasMediaSignals: true,
      fromPage: true,
    });
    expect(result.type).toBe('video');
    expect(result.confidence).toBe('medium');
  });
});
