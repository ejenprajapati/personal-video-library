import { describe, expect, it } from 'vitest';
import { adaptGoPlay, adaptKissKH } from './videoAdapters';

function documentFor(head: string) {
  document.head.innerHTML = head;
  document.body.innerHTML = '';
  return document;
}

describe('video adapters', () => {
  it('adapts GoPlay movie/series/episode public page structures conservatively', () => {
    const movie = documentFor('<title>Example Movie - GoPlay</title><meta name="description" content="Full movie and release date" />');
    expect(adaptGoPlay(movie, new URL('https://goplay.example/movie/example'))?.providerHint).toBe('movie');

    const series = documentFor('<title>Example Series Season 1 - GoPlay</title><meta property="og:type" content="video.episode" />');
    const result = adaptGoPlay(series, new URL('https://goplay.example/series/example/season/1/episode/2'));
    expect(result?.providerHint).toBe('tv-series');
    expect(result?.seasonNumber).toBe(1);
    expect(result?.episodeNumber).toBe(2);
  });

  it('adapts KissKH anime and TV series pages without private APIs', () => {
    const anime = documentFor('<title>Example Anime Episode 3</title><meta name="description" content="Anime series season 1" />');
    const animeResult = adaptKissKH(anime, new URL('https://kisskh.example/anime/example/episode/3'));
    expect(animeResult?.providerHint).toBe('anime');
    expect(animeResult?.episodeNumber).toBe(3);

    const drama = documentFor('<title>Example Drama Series - KissKH</title><meta property="og:type" content="video.episode" />');
    expect(adaptKissKH(drama, new URL('https://kisskh.example/drama/example'))?.providerHint).toBe('tv-series');
  });

  it('returns no provider hint for unrelated pages', () => {
    const generic = documentFor('<title>About GoPlay</title><meta name="description" content="Company information" />');
    expect(adaptGoPlay(generic, new URL('https://goplay.example/about'))).toBeNull();
  });
});
