import { parseHttpUrl } from '../../utils/url';

/**
 * Universal thumbnail/poster image extraction (Phase 3.2).
 * Pure DOM function; provider-specific extractors may add better candidates
 * before this generic fallback. It never downloads or stores image bytes.
 */

export interface ImageCandidate {
  url: string;
  score: number;
  source: 'jsonld' | 'og' | 'twitter' | 'meta' | 'dom' | 'provider';
}

const TRACKING_PIXEL_PATTERN = /(1x1|pixel|tracking|beacon|spacer|blank\.gif|transparent)/i;

function cleanUrl(value: unknown, baseUrl: URL): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  let resolved: URL;
  try {
    resolved = new URL(trimmed, baseUrl);
  } catch {
    return undefined;
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return undefined;
  const parsed = parseHttpUrl(resolved.href);
  if (!parsed) return undefined;
  if (TRACKING_PIXEL_PATTERN.test(resolved.pathname)) return undefined;
  return resolved.href;
}

function metaContent(doc: Document, selectors: string[]): string[] {
  const out: string[] = [];
  for (const selector of selectors) {
    for (const el of doc.querySelectorAll(selector)) {
      const value = el.getAttribute('content')?.trim();
      if (value) out.push(value);
    }
  }
  return out;
}

function collectJsonLdImages(doc: Document, baseUrl: URL): string[] {
  const found: string[] = [];
  const visit = (value: unknown, depth = 0): void => {
    if (depth > 8 || value == null) return;
    if (typeof value === 'string') {
      const url = cleanUrl(value, baseUrl);
      if (url) found.push(url);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value !== 'object') return;
    const record = value as Record<string, unknown>;

    for (const key of ['image', 'thumbnailUrl', 'thumbnail', 'poster', 'contentUrl']) {
      visit(record[key], depth + 1);
    }
    // Relevant nested structured objects.
    for (const key of ['@graph', 'mainEntity', 'subjectOf', 'video', 'partOfSeries']) {
      visit(record[key], depth + 1);
    }
    if (typeof record['url'] === 'string') visit(record['url'], depth + 1);
  };

  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    const text = script.textContent;
    if (!text) continue;
    try {
      visit(JSON.parse(text) as unknown);
    } catch {
      // Malformed JSON-LD is ignored; generic metadata remains available.
    }
  }
  return found;
}

function parseSizeHint(url: URL): { width: number; height: number } {
  const width = Number(url.searchParams.get('w') ?? url.searchParams.get('width') ?? 0);
  const height = Number(url.searchParams.get('h') ?? url.searchParams.get('height') ?? 0);
  return { width: Number.isFinite(width) ? width : 0, height: Number.isFinite(height) ? height : 0 };
}

function domImageCandidates(doc: Document, baseUrl: URL): string[] {
  const candidates: string[] = [];
  const selectors = [
    'main img',
    'article img',
    '[class*="poster"] img',
    '[class*="thumbnail"] img',
    '[class*="cover"] img',
    '[itemprop="image"]',
  ];
  for (const selector of selectors) {
    for (const el of doc.querySelectorAll(selector)) {
      const img = el instanceof HTMLImageElement ? el : null;
      const attr =
        img?.currentSrc ||
        img?.getAttribute('src') ||
        img?.getAttribute('data-src') ||
        img?.getAttribute('data-lazy-src') ||
        el.getAttribute('content') ||
        el.getAttribute('src');
      const url = cleanUrl(attr, baseUrl);
      if (url) candidates.push(url);
    }
  }
  return candidates;
}

/** Extract and rank a single best valid thumbnail/poster URL. */
export function extractUniversalThumbnail(doc: Document, pageUrl: string): string | undefined {
  const base = parseHttpUrl(pageUrl);
  if (!base) return undefined;
  const candidates: ImageCandidate[] = [];
  const add = (source: ImageCandidate['source'], values: string[], score: number) => {
    for (const value of values) {
      const url = cleanUrl(value, base);
      if (!url) continue;
      candidates.push({ url, source, score });
    }
  };

  // 1) JSON-LD.
  add('jsonld', collectJsonLdImages(doc, base), 100);

  // 2) Open Graph URL variants.
  add('og', metaContent(doc, [
    'meta[property="og:image:secure_url"]',
  ]), 95);
  add('og', metaContent(doc, [
    'meta[property="og:image:url"]',
  ]), 92);
  add('og', metaContent(doc, [
    'meta[property="og:image"]',
  ]), 90);

  // 3) Twitter/X variants.
  add('twitter', metaContent(doc, [
    'meta[name="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'meta[property="twitter:image"]',
  ]), 80);

  // 4) Standard image metadata.
  add('meta', metaContent(doc, [
    'meta[itemprop="image"]',
    'meta[name="thumbnail"]',
    'link[rel="image_src"]',
  ]), 70);

  // 5) Conservative main-content DOM fallback.
  add('dom', domImageCandidates(doc, base), 50);

  // Select only useful poster/content candidates. De-duplicate first.
  const best = new Map<string, ImageCandidate>();
  for (const candidate of candidates) {
    let score = candidate.score;
    const url = new URL(candidate.url);
    const size = parseSizeHint(url);
    const pathname = url.pathname.toLowerCase();
    if (size.width >= 200 && size.width <= 6000) score += 10;
    if (size.height >= 200 && size.height <= 6000) score += 10;
    if (/poster|cover|thumb|image|photo|media|og_image/i.test(pathname)) score += 8;
    if (/logo|avatar|profile|advert|banner|sprite|icon|favicon|sidebar/i.test(pathname)) score -= 40;
    const existing = best.get(candidate.url);
    if (!existing || score > existing.score) {
      best.set(candidate.url, { ...candidate, score });
    }
  }

  return [...best.values()].sort((a, b) => b.score - a.score)[0]?.url;
}
