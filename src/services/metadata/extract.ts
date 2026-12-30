import type { ContentType, ExtractedMetadata } from '../../types/entities';
import { cleanText } from '../../utils/text';
import { parseHttpUrl } from '../../utils/url';
import { youtubeMetadata } from './providers/youtube';
import { classifyContent } from './contentClassification';
import { adaptGoPlay, adaptKissKH } from './providers/videoAdapters';
import { extractUniversalThumbnail } from './imageExtraction';

/**
 * Pure metadata extraction over a Document (ARCHITECTURE §6, SPEC §8).
 *
 * Priority per field: JSON-LD structured data → Open Graph/Twitter →
 * standard HTML metadata → document title → (caller-side URL fallback).
 * Provider supplements fill gaps and clean titles; they never override
 * structured-data values. Reads only public page content — no network,
 * no private APIs, never throws.
 */

type JsonRecord = Record<string, unknown>;

function metaContent(doc: Document, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const content = cleanText(el?.getAttribute('content'));
    if (content) return content;
  }
  return undefined;
}

function jsonLdObjects(doc: Document): JsonRecord[] {
  const found: JsonRecord[] = [];
  const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
  const visit = (value: unknown, depth: number): void => {
    if (depth > 6 || value == null) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value === 'object') {
      const record = value as JsonRecord;
      found.push(record);
      visit(record['@graph'], depth + 1);
    }
  };
  scripts.forEach((script) => {
    const text = script.textContent;
    if (!text) return;
    try {
      visit(JSON.parse(text) as unknown, 0);
    } catch {
      // Malformed JSON-LD block: skip it, other fallbacks still apply.
    }
  });
  return found;
}

function asText(value: unknown): string | undefined {
  if (typeof value === 'string') return cleanText(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = asText(item);
      if (text) return text;
    }
  }
  if (value != null && typeof value === 'object') {
    const record = value as JsonRecord;
    return asText(record['name']) ?? asText(record['title']);
  }
  return undefined;
}

function asUrlText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = asUrlText(item);
      if (text) return text;
    }
  }
  if (value != null && typeof value === 'object') {
    const record = value as JsonRecord;
    return asUrlText(record['url']) ?? asUrlText(record['contentUrl']);
  }
  return undefined;
}

function jsonLdTypeScore(record: JsonRecord): number {
  const type = asText(record['@type'])?.toLowerCase() ?? '';
  if (type.includes('videoobject')) return 4;
  if (type.includes('movie')) return 4;
  if (type.includes('tvseries') || type.includes('episode')) return 4;
  if (type === 'webpage' || type === 'article') return 1;
  return 2;
}

function jsonLdContentType(record: JsonRecord): ContentType | undefined {
  const type = asText(record['@type'])?.toLowerCase() ?? '';
  if (type.includes('movie')) return 'movie';
  if (type.includes('tvseries')) return 'tv-series';
  if (type.includes('videoobject') || type.includes('episode')) return 'video';
  return undefined;
}

/** Parses ISO-8601 durations like PT1H2M3S / P1DT2H3M4S into seconds. */
export function parseIso8601DurationSeconds(value: string): number | undefined {
  const match =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
      value.trim(),
    );
  if (!match) return undefined;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total >= 0 ? Math.round(total) : undefined;
}

function extractGeneric(doc: Document): ExtractedMetadata {
  const out: ExtractedMetadata = {};

  // 1) Structured data (JSON-LD), best-scoring object first.
  const candidates = jsonLdObjects(doc)
    .map((record) => ({ record, score: jsonLdTypeScore(record) }))
    .sort((a, b) => b.score - a.score);
  for (const { record } of candidates) {
    out.structuredType ??= asText(record['@type']);
    out.title ??= asText(record['name']) ?? asText(record['title']);
    out.description ??= asText(record['description']);
    const thumb = asUrlText(record['thumbnailUrl']) ?? asUrlText(record['thumbnail']);
    if (thumb && parseHttpUrl(thumb)) out.thumbnailUrl ??= thumb;
    out.creator ??=
      asText(record['author']) ??
      asText(record['creator']) ??
      asText(record['publisher']);
    const duration = asText(record['duration']);
    if (duration) {
      out.durationSeconds ??= parseIso8601DurationSeconds(duration);
    }
    out.contentTypeHint ??= jsonLdContentType(record);
  }

  // 2) Open Graph / Twitter cards.
  out.title ??= metaContent(doc, [
    'meta[property="og:title"]',
    'meta[name="twitter:title"]',
  ]);
  out.description ??= metaContent(doc, [
    'meta[property="og:description"]',
    'meta[name="twitter:description"]',
    'meta[name="description"]',
  ]);
  const ogImage = metaContent(doc, [
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
    'link[rel="image_src"]',
  ]);
  if (ogImage && parseHttpUrl(ogImage)) out.thumbnailUrl ??= ogImage;
  out.creator ??= metaContent(doc, ['meta[name="author"]']);

  if (out.durationSeconds === undefined) {
    const ogDuration = metaContent(doc, ['meta[property="og:video:duration"]']);
    const seconds = ogDuration ? Number(ogDuration) : Number.NaN;
    if (Number.isFinite(seconds) && seconds >= 0) {
      out.durationSeconds = Math.round(seconds);
    }
  }

  const ogType = metaContent(doc, ['meta[property="og:type"]'])?.toLowerCase();
  if (ogType) out.ogType = ogType;
  if (!out.contentTypeHint && ogType) {
    if (ogType === 'video.movie') out.contentTypeHint = 'movie';
    else if (ogType === 'video.episode' || ogType === 'video.other') {
      out.contentTypeHint = 'video';
    }
  }

  // 3) Document title (URL fallback is the caller's responsibility).
  out.title ??= cleanText(doc.title);
  return out;
}

export function extractMetadata(doc: Document, urlString: string): ExtractedMetadata {
  try {
    const generic = extractGeneric(doc);
    let url: URL | null = null;
    try {
      url = new URL(urlString);
    } catch {
      url = null;
    }
    if (!url) return generic;
    const provider = youtubeMetadata(doc, url, generic);
    const adapter = adaptGoPlay(doc, url) ?? adaptKissKH(doc, url);
    const merged: ExtractedMetadata = { ...generic };
    // Provider fills gaps; the only override allowed is title cleaning.
    merged.title = provider.title ?? generic.title;
    merged.description ??= provider.description;
    merged.thumbnailUrl ??= provider.thumbnailUrl;
    if (adapter?.thumbnailUrl) merged.thumbnailUrl ??= adapter.thumbnailUrl;
    // Universal pipeline: website/JSON-LD/OG/Twitter/meta/main-DOM, resolved
    // against the page URL and validated before storage.
    merged.thumbnailUrl ??= extractUniversalThumbnail(doc, url.href);
    merged.creator ??= provider.creator;
    merged.durationSeconds ??= provider.durationSeconds;
    merged.structuredType ??= provider.structuredType;
    merged.ogType ??= provider.ogType;
    // Final classification precedence (ARCH §6.2): structured @type → OG
    // type → provider/extractor hint → YouTube URL pattern → default.
    const classification = classifyContent({
      url,
      title: merged.title,
      description: merged.description,
      creator: merged.creator,
      structuredType: merged.structuredType,
      ogType: merged.ogType,
      providerHint: adapter?.providerHint ?? provider.contentTypeHint ?? generic.contentTypeHint,
      seriesName: adapter?.seriesName,
      seasonNumber: adapter?.seasonNumber,
      episodeNumber: adapter?.episodeNumber,
      releaseYear: adapter?.releaseYear,
      hasMediaSignals: Boolean(
        generic.durationSeconds || generic.thumbnailUrl || generic.title,
      ),
      fromPage: true,
    });
    merged.contentTypeHint = classification.type;
    merged.classificationConfidence = classification.confidence;
    merged.classificationReasons = classification.reasons;
    merged.seriesName = adapter?.seriesName;
    merged.seasonNumber = adapter?.seasonNumber;
    merged.episodeNumber = adapter?.episodeNumber;
    merged.releaseYear = adapter?.releaseYear;
    // Legacy fallback now uses bookmark when there is no reliable media signal.
    // The first YouTube/provider/classifier signals remain deterministic.
    if (classification.type === 'bookmark') merged.contentTypeHint = 'bookmark';
    return merged;
  } catch {
    // Extraction must never throw into the save pipeline.
    return {};
  }
}
