import type { ContentType } from '../../types/entities';
import { youtubeContentTypeHint } from './providers/youtube';

/**
 * Content-type classification (ARCHITECTURE §6.2, SPEC FR-18).
 *
 * Signal precedence: JSON-LD @type → Open Graph type → extractor/provider
 * hint → YouTube URL pattern → default. The domain name alone NEVER
 * decides a type (a drama-site page is not auto-classified tv-series);
 * uncertain pages default to `other` unless media signals are present.
 * Every result is user-correctable in the UI.
 */

export interface ClassificationSignals {
  url: URL;
  structuredType?: string;
  ogType?: string;
  contentTypeHint?: ContentType;
  /** Duration/thumbnail/title present — a page that looks like media. */
  hasMediaSignals?: boolean;
  /** False for manual pasted URLs and context-menu link targets. */
  fromPage?: boolean;
}

export function contentTypeFromStructuredType(
  structuredType: string | undefined,
): ContentType | undefined {
  if (!structuredType) return undefined;
  const type = structuredType.toLowerCase();
  if (type.includes('movie')) return 'movie';
  if (type.includes('tvseries') || type.includes('tv_series')) return 'tv-series';
  if (type.includes('videoobject') || type.includes('episode')) return 'video';
  if (type.includes('playlist')) return 'playlist';
  if (type.includes('anime')) return 'anime';
  if (type.includes('article') || type.includes('webpage') || type.includes('newsarticle')) return 'bookmark';
  return undefined;
}

export function contentTypeFromOgType(
  ogType: string | undefined,
): ContentType | undefined {
  if (!ogType) return undefined;
  const type = ogType.toLowerCase();
  if (type === 'video.movie') return 'movie';
  if (type === 'video.episode' || type === 'video.other') return 'video';
  if (type.includes('article') || type === 'website') return 'bookmark';
  return undefined;
}

export function classifyContentType(signals: ClassificationSignals): ContentType {
  return (
    contentTypeFromStructuredType(signals.structuredType) ??
    contentTypeFromOgType(signals.ogType) ??
    signals.contentTypeHint ??
    youtubeContentTypeHint(signals.url) ??
    (signals.fromPage !== false && signals.hasMediaSignals ? 'video' : 'other')
  );
}
