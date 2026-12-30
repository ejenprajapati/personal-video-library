import type { ContentType } from '../../types/entities';

export type ClassificationConfidence = 'high' | 'medium' | 'low';

export interface ContentClassification {
  type: ContentType;
  confidence: ClassificationConfidence;
  reasons: string[];
}

/** User-facing six types. "other" is retained in the DB schema for
 * backward compatibility and is exposed/migrated to "bookmark" at UI/API
 * boundaries; no database migration is needed for the existing items. */
export const SUPPORTED_CONTENT_TYPES: ContentType[] = [
  'video',
  'movie',
  'tv-series',
  'anime',
  'playlist',
  'bookmark',
];

export function userFacingContentType(type: ContentType | undefined): ContentType {
  return type === 'other' || type === undefined ? 'bookmark' : type;
}
