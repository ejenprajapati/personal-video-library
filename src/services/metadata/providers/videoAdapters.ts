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
  thumbnailUrl?: string;
}

function host(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

function providerThumbnail(doc: Document, baseUrl: URL): string | undefined {
  for (const selector of [
    'meta[property="og:image"]',
    'meta[property="og:image:url"]',
    'meta[property="og:image:secure_url"]',
    'meta[name="twitter:image"]',
  ]) {
    const value = doc.querySelector(selector)?.getAttribute('content')?.trim();
    if (!value) continue;
    try {
      const resolved = new URL(value, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') return resolved.href;
    } catch {
      // Ignore malformed provider image values.
    }
  }
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed = JSON.parse(script.textContent ?? 'null') as unknown;
      const visit = (value: unknown, depth = 0): string | undefined => {
        if (depth > 8 || value == null) return undefined;
        if (typeof value === 'string') {
          try {
            const resolved = new URL(value, baseUrl);
            return resolved.protocol === 'http:' || resolved.protocol === 'https:'
              ? resolved.href
              : undefined;
          } catch { return undefined; }
        }
        if (Array.isArray(value)) {
          for (const item of value) {
            const found = visit(item, depth + 1);
            if (found) return found;
          }
          return undefined;
        }
        if (typeof value !== 'object') return undefined;
        const record = value as Record<string, unknown>;
        for (const key of ['image', 'thumbnailUrl', 'thumbnail', 'poster', 'contentUrl']) {
          const found = visit(record[key], depth + 1);
          if (found) return found;
        }
        for (const key of ['@graph', 'mainEntity']) {
          const found = visit(record[key], depth + 1);
          if (found) return found;
        }
        return typeof record['url'] === 'string' ? visit(record['url'], depth + 1) : undefined;
      };
      const found = visit(parsed);
      if (found) return found;
    } catch {
      // Ignore malformed JSON-LD.
    }
  }
  return undefined;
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
  const thumbnailUrl = providerThumbnail(doc, url);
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
      thumbnailUrl,
    };
  }
  if (/movie|film|duration|release/.test(blob) && !/series|season|episode/.test(blob)) {
    return { providerHint: 'movie', reason: ['GoPlay movie detail signal'], thumbnailUrl };
  }
  if (/series|season|episode|show|drama/.test(blob) && !/movie|film/.test(blob)) {
    return {
      providerHint: 'tv-series',
      reason: ['GoPlay series detail signal'],
      seasonNumber,
      episodeNumber,
      thumbnailUrl,
    };
  }
  if (ldText.includes('movie')) {
    return { providerHint: 'movie', reason: ['GoPlay JSON-LD Movie signal'], thumbnailUrl };
  }
  if (ldText.includes('tvseries') || ldText.includes('episode')) {
    return { providerHint: 'tv-series', reason: ['GoPlay JSON-LD series/episode signal'], thumbnailUrl };
  }
  return null;
}

/** KissKH public page/URL hint adapter (no private API or auth scraping). */
export function adaptKissKH(doc: Document, url: URL): AdapterResult | null {
  const h = host(url);
  if (!h.includes('kisskh')) return null;
  const blob = `${titleOrDescription(doc)} ${url.pathname.toLowerCase()}`;
  const thumbnailUrl = providerThumbnail(doc, url);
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
    return { providerHint: 'anime', reason: ['KissKH anime series/episode signal'], seasonNumber, episodeNumber, thumbnailUrl };
  }
  if (/episode|season|series|drama/.test(blob)) {
    return { providerHint: 'tv-series', reason: ['KissKH TV-series signal'], seasonNumber, episodeNumber, thumbnailUrl };
  }
  if (/anime/.test(ldText)) {
    return { providerHint: 'anime', reason: ['KissKH JSON-LD anime signal'], seasonNumber, episodeNumber, thumbnailUrl };
  }
  return null;
}
