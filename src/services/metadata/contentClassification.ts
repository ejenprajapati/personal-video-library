import type { ContentType } from '../../types/entities';
import type { ContentClassification } from './classificationTypes';

export interface ClassificationSignals {
  url: URL;
  title?: string;
  description?: string;
  creator?: string;
  structuredType?: string;
  ogType?: string;
  seriesName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseYear?: number;
  providerHint?: ContentType;
  hasMediaSignals?: boolean;
  fromPage?: boolean;
}

const LOW = (type: ContentType, reasons: string[]): ContentClassification => ({ type, confidence: 'low', reasons });

function host(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

function text(title?: string, description?: string): string {
  return `${title ?? ''} ${description ?? ''}`.toLowerCase();
}

function matchesProviderHost(url: URL, provider: 'goplay' | 'kisskh'): boolean {
  const h = host(url);
  if (provider === 'goplay') return h.includes('goplay');
  return h.includes('kisskh') || h.includes('kisskh.co');
}

/** Deterministic hierarchy:
 * structured/provider signals -> URL patterns -> conservative title signals
 * -> bookmark fallback. This function never claims a type based on domain alone.
 */
export function classifyContent(signals: ClassificationSignals): ContentClassification {
  const h = host(signals.url);
  const blob = text(signals.title, signals.description);

  // High-confidence YouTube URL patterns.
  if (h === 'youtu.be' || h.endsWith('youtube.com') || h.endsWith('youtube-nocookie.com')) {
    const p = signals.url.pathname.toLowerCase();
    if (p.startsWith('/playlist') || signals.url.searchParams.has('list')) {
      return { type: 'playlist', confidence: 'high', reasons: ['YouTube playlist URL pattern'] };
    }
    if (
      p.startsWith('/watch') || p.startsWith('/shorts/') || p.startsWith('/live/') || h === 'youtu.be'
    ) {
      return { type: 'video', confidence: 'high', reasons: ['YouTube individual/watch/short/live URL pattern'] };
    }
  }

  // High/medium structured JSON-LD / OpenGraph.
  const structured = (signals.structuredType ?? '').toLowerCase();
  if (structured.includes('movie')) {
    return { type: 'movie', confidence: 'high', reasons: ['Structured JSON-LD type: Movie'] };
  }
  if (structured.includes('tvseries')) {
    return { type: 'tv-series', confidence: 'high', reasons: ['Structured JSON-LD type: TVSeries'] };
  }
  if (structured.includes('episode') && (signals.seriesName || signals.seasonNumber !== undefined || signals.episodeNumber !== undefined)) {
    return { type: 'tv-series', confidence: 'high', reasons: ['Structured episode plus series metadata'] };
  }
  if (structured.includes('videoobject')) {
    return { type: 'video', confidence: 'high', reasons: ['Structured JSON-LD type: VideoObject'] };
  }

  const og = (signals.ogType ?? '').toLowerCase();
  if (og === 'video.movie') return { type: 'movie', confidence: 'high', reasons: ['Open Graph video.movie'] };
  if (og === 'video.episode') return { type: 'tv-series', confidence: 'medium', reasons: ['Open Graph video.episode'] };
  if (og === 'video.other') {
    return { type: 'video', confidence: 'medium', reasons: ['Open Graph video.* signal'] };
  }

  // Provider hints are only accepted when backed by explicit provider URL/page signals.
  if (matchesProviderHost(signals.url, 'goplay') && signals.providerHint) {
    if (signals.providerHint === 'tv-series' || signals.providerHint === 'anime' || signals.providerHint === 'movie') {
      return {
        type: signals.providerHint,
        confidence: 'medium',
        reasons: ['GoPlay URL/page adapter signal'],
      };
    }
  }
  if (matchesProviderHost(signals.url, 'kisskh') && signals.providerHint) {
    if (signals.providerHint === 'anime' || signals.providerHint === 'tv-series' || signals.providerHint === 'movie') {
      return {
        type: signals.providerHint,
        confidence: 'medium',
        reasons: ['KissKH URL/page adapter signal'],
      };
    }
  }

  // Conservative generic title/OG signals.
  if (/\b(anime|anime series|episode)\b/.test(blob) && /(?:episode|season|\bep\.?\s*\d+)/.test(blob)) {
    return { type: 'anime', confidence: 'medium', reasons: ['Anime/episode title content signal'] };
  }
  if (/\b(season|episode|tv series|series)\b/.test(blob)) {
    return { type: 'tv-series', confidence: 'medium', reasons: ['Series/episode title signal'] };
  }
  if (/\b(movie|film|full movie)\b/.test(blob)) {
    return { type: 'movie', confidence: 'medium', reasons: ['Movie/film title signal'] };
  }
  if (/\b(playlist|watch later|collection)\b/.test(blob) && signals.url.searchParams.has('list')) {
    return { type: 'playlist', confidence: 'medium', reasons: ['Playlist title/list URL signal'] };
  }

  // Strong generic media signals (embedded/declared) are video, but with
  // lower confidence than structured data or provider URL patterns.
  if (signals.hasMediaSignals && signals.ogType?.startsWith('video')) {
    return { type: 'video', confidence: 'medium', reasons: ['Declared generic video metadata'] };
  }

  // Manual URL or sparse unknown page is a bookmark — never a guessed video.
  if (!signals.fromPage || !signals.title && !signals.description && !signals.hasMediaSignals) {
    return LOW('bookmark', ['No reliable page media signal']);
  }

  return LOW(signals.providerHint === 'video' ? 'video' : 'bookmark', [
    'No strong or reliable media classification signal',
  ]);
}
