/** Conservative public-page adapters (no private APIs, no protected content).
 * Provider fields are hints only; the classifier decides from real signals
 * and URL patterns. No adapter calls networks or scrapes authentication-only
 * data.
 */
import type { ContentType } from '../../../types/entities';

export interface AdapterResult {
  providerHint?: ContentType;
  reason: string[];
  seriesName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseYear?: number;
}

function host(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

function titleOrDescription(doc: Document): string {
  const title = doc.querySelector('title')?.textContent ?? '';
  const desc =
    doc.querySelector('meta[name="description"]')?.getAttribute('content') ??
    doc.querySelector('meta[property="og:description"]')?.getAttribute('content') ??
    '';
  return `${title} ${desc}`.toLowerCase();
}

/** GoPlay public page structure/URL hint adapter (fixture-tested). */
export function adaptGoPlay(doc: Document, url: URL): AdapterResult | null {
  if (!host(url).includes('goplay')) return null;
  const blob = `${titleOrDescription(doc)} ${url.pathname.toLowerCase()}`;
  const ldText = [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .map((node) => node.textContent ?? '')
    .join(' ') .toLowerCase();

  const episodeMatch =
    blob.match(/(?:episode|ep\.?)\s*(\d+)/) ??
    url.pathname.match(/(?:episode|ep\.?)\/(\d+)/i) ??
    url.pathname.match(/e(\d+)/i);
  const seasonMatch =
    blob.match(/(?:season|s)\s*(\d+)/) ??
    url.pathname.match(/(?:season|s)\/(\d+)/i) ??
    url.pathname.match(/s(\d+)e/i);
  const episodeNumber = episodeMatch ? Number(episodeMatch[1]) : undefined;
  const seasonNumber = seasonMatch ? Number(seasonMatch[1]) : undefined;

  if (/episode|ep\.?|s\d+e\d+/.test(blob) && /series|show|season/.test(blob)) {
    return {
      providerHint: 'tv-series',
      reason: ['GoPlay episode/series URL or title signal'],
      seasonNumber,
      episodeNumber,
    };
  }
  if (/movie|film|duration|release/.test(blob) && !/series|season|episode/.test(blob)) {
    return { providerHint: 'movie', reason: ['GoPlay movie detail signal'] };
  }
  if (/series|season|episode|show|drama/.test(blob) && !/movie|film/.test(blob)) {
    return {
      providerHint: 'tv-series',
      reason: ['GoPlay series detail signal'],
      seasonNumber,
      episodeNumber,
    };
  }
  if (ldText.includes('movie')) {
    return { providerHint: 'movie', reason: ['GoPlay JSON-LD Movie signal'] };
  }
  if (ldText.includes('tvseries') || ldText.includes('episode')) {
    return { providerHint: 'tv-series', reason: ['GoPlay JSON-LD series/episode signal'] };
  }
  return null;
}

/** KissKH public page/URL hint adapter (no private API or auth scraping). */
export function adaptKissKH(doc: Document, url: URL): AdapterResult | null {
  const h = host(url);
  if (!h.includes('kisskh')) return null;
  const blob = `${titleOrDescription(doc)} ${url.pathname.toLowerCase()}`;
  const ldText = [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .map((node) => node.textContent ?? '')
    .join(' ') .toLowerCase();

  const episodeMatch =
    blob.match(/(?:episode|ep\.?)\s*(\d+)/) ??
    url.pathname.match(/(?:episode|ep\.?)\/(\d+)/i) ??
    url.pathname.match(/e(\d+)/i);
  const seasonMatch =
    blob.match(/(?:season|s)\s*(\d+)/) ??
    url.pathname.match(/(?:season|s)\/(\d+)/i) ??
    url.pathname.match(/s(\d+)e/i);
  const episodeNumber = episodeMatch ? Number(episodeMatch[1]) : undefined;
  const seasonNumber = seasonMatch ? Number(seasonMatch[1]) : undefined;

  if (/anime|animation/.test(blob) && /episode|season|series/.test(blob)) {
    return { providerHint: 'anime', reason: ['KissKH anime series/episode signal'], seasonNumber, episodeNumber };
  }
  if (/episode|season|series|drama/.test(blob)) {
    return { providerHint: 'tv-series', reason: ['KissKH TV-series signal'], seasonNumber, episodeNumber };
  }
  if (/anime/.test(ldText)) {
    return { providerHint: 'anime', reason: ['KissKH JSON-LD anime signal'], seasonNumber, episodeNumber };
  }
  return null;
}
