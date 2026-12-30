import {
  builtinLibraryIdForType,
  builtinLibrarySeeds,
  systemSavedViewSeeds,
} from '../../db/defaultLibraries';
import {
  BACKUP_FORMAT,
  CURRENT_BACKUP_VERSION,
} from '../../types/backup';
import type {
  CardSize,
  Collection,
  ContentType,
  ItemCollection,
  ItemTag,
  Library,
  LibraryKind,
  MaxColumns,
  SavedItem,
  SavedView,
  SavedViewFilterConfig,
  Series,
  SortOrder,
  Tag,
  TagOrigin,
  ThemePreference,
  UserPreferences,
  ViewMode,
  WatchStatus,
} from '../../types/entities';
import { normaliseUrl } from '../url/normalise';
import { normaliseNameKey } from '../../utils/text';
import { parseHttpUrl } from '../../utils/url';
import type { BackupValidationResult, ValidatedBackupData } from './types';

const CONTENT_TYPES: readonly ContentType[] = [
  'video',
  'movie',
  'tv-series',
  'anime',
  'playlist',
  'bookmark',
  'other',
];
const BUILTIN_TYPES: readonly Exclude<ContentType, 'other'>[] = [
  'video',
  'movie',
  'tv-series',
  'anime',
  'playlist',
  'bookmark',
];
const WATCH_STATUSES: readonly WatchStatus[] = [
  'want-to-watch',
  'watching',
  'completed',
  'skipped',
];
const VIEW_MODES: readonly ViewMode[] = ['grid', 'list'];
const SORT_ORDERS: readonly SortOrder[] = [
  'created-desc',
  'created-asc',
  'title-asc',
  'updated-desc',
];
const VIEW_SORTS = [
  'recently-added',
  'oldest-added',
  'alphabetical',
  'recently-updated',
  ...SORT_ORDERS,
] as const;
const TAG_ORIGINS: readonly TagOrigin[] = ['manual', 'suggested'];
const LIBRARY_KINDS: readonly LibraryKind[] = ['builtin', 'custom'];
const SAVED_VIEW_KINDS = ['system', 'custom'] as const;
const SAVED_VIEW_KEYS = [
  'recent',
  'want-to-watch',
  'watching',
  'completed',
  'archived',
] as const;
const CONFIDENCES = ['high', 'medium', 'low'] as const;
const CLASSIFICATION_SOURCES = ['auto', 'user'] as const;
const THEMES: readonly ThemePreference[] = ['light', 'dark', 'system'];
const CARD_SIZES: readonly CardSize[] = ['small', 'medium', 'large'];
const MAX_COLUMNS: readonly MaxColumns[] = [2, 3, 4, 5, 6];

const MAX_ID_LEN = 128;
const MAX_TITLE_LEN = 1000;
const MAX_TEXT_LEN = 20_000;
const MAX_URL_LEN = 4096;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readRequiredString(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  maxLen: number,
  errors: string[],
): string | undefined {
  const value = obj[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    errors.push(`${label}: "${field}" must be a non-empty string.`);
    return undefined;
  }
  if (value.length > maxLen) {
    errors.push(`${label}: "${field}" exceeds maximum length (${maxLen}).`);
    return undefined;
  }
  return value.trim();
}

function readOptionalString(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  maxLen: number,
  errors: string[],
): string | undefined {
  const value = obj[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    errors.push(`${label}: "${field}" must be a string when provided.`);
    return undefined;
  }
  if (value.length > maxLen) {
    errors.push(`${label}: "${field}" exceeds maximum length (${maxLen}).`);
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readTimestamp(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  errors: string[],
): number | undefined {
  const value = obj[field];
  if (typeof value !== 'string') {
    errors.push(`${label}: "${field}" must be an ISO-8601 timestamp string.`);
    return undefined;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    errors.push(`${label}: "${field}" is not a valid ISO-8601 timestamp.`);
    return undefined;
  }
  return parsed;
}

function readOptionalTimestamp(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  errors: string[],
): number | undefined {
  const value = obj[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    errors.push(`${label}: "${field}" must be an ISO-8601 timestamp string when provided.`);
    return undefined;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    errors.push(`${label}: "${field}" is not a valid ISO-8601 timestamp.`);
    return undefined;
  }
  return parsed;
}

function readOptionalNonNegInt(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  errors: string[],
): number | undefined {
  const value = obj[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    errors.push(`${label}: "${field}" must be an integer >= 0.`);
    return undefined;
  }
  return value;
}

function readEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  label: string,
  errors: string[],
): T | undefined {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    errors.push(`${label}: invalid "${field}" value.`);
    return undefined;
  }
  return value as T;
}

function readOptionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  label: string,
  errors: string[],
): T | undefined {
  if (value === undefined || value === null) return undefined;
  return readEnum(value, allowed, field, label, errors);
}

function validateIdArrayUniqueness(
  rows: Array<{ id: string }>,
  label: string,
  errors: string[],
): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (ids.has(row.id)) {
      errors.push(`${label}: duplicate id "${row.id}".`);
    } else {
      ids.add(row.id);
    }
  }
  return ids;
}

function validateUniqueNormalisedName(
  rows: Array<{ normalisedName: string }>,
  label: string,
  errors: string[],
): void {
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.normalisedName)) {
      errors.push(`${label}: duplicate normalisedName "${row.normalisedName}".`);
    } else {
      seen.add(row.normalisedName);
    }
  }
}

function validatePreferences(
  raw: unknown,
  errors: string[],
): UserPreferences | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    errors.push('data.preferences must be an object or null.');
    return null;
  }
  const label = 'preferences';
  if (raw.id !== undefined && raw.id !== 'preferences') {
    errors.push('preferences: "id" must be "preferences" when provided.');
  }
  const viewMode = readEnum(raw.viewMode, VIEW_MODES, 'viewMode', label, errors);
  const defaultSort = readEnum(raw.defaultSort, SORT_ORDERS, 'defaultSort', label, errors);
  if (typeof raw.smartTagsEnabled !== 'boolean') {
    errors.push('preferences: "smartTagsEnabled" must be a boolean.');
  }
  const createdAt = readTimestamp(raw, 'createdAt', label, errors);
  const updatedAt = readTimestamp(raw, 'updatedAt', label, errors);
  const sidebarCollapsed =
    raw.sidebarCollapsed === undefined || raw.sidebarCollapsed === null
      ? undefined
      : typeof raw.sidebarCollapsed === 'boolean'
        ? raw.sidebarCollapsed
        : (errors.push('preferences: "sidebarCollapsed" must be a boolean.'), undefined);
  const theme = readOptionalEnum(raw.theme, THEMES, 'theme', label, errors);
  const cardSize = readOptionalEnum(raw.cardSize, CARD_SIZES, 'cardSize', label, errors);
  let maxColumns: MaxColumns | undefined;
  if (raw.maxColumns !== undefined && raw.maxColumns !== null) {
    if (typeof raw.maxColumns === 'number' && MAX_COLUMNS.includes(raw.maxColumns as MaxColumns)) {
      maxColumns = raw.maxColumns as MaxColumns;
    } else {
      errors.push('preferences: "maxColumns" must be an integer between 2 and 6.');
    }
  }
  const lastExportedAt = readOptionalTimestamp(raw, 'lastExportedAt', label, errors);

  if (!viewMode || !defaultSort || typeof raw.smartTagsEnabled !== 'boolean' || createdAt === undefined || updatedAt === undefined) {
    return null;
  }

  return {
    id: 'preferences',
    viewMode,
    defaultSort,
    smartTagsEnabled: raw.smartTagsEnabled,
    ...(sidebarCollapsed !== undefined ? { sidebarCollapsed } : {}),
    ...(theme !== undefined ? { theme } : {}),
    ...(cardSize !== undefined ? { cardSize } : {}),
    ...(maxColumns !== undefined ? { maxColumns } : {}),
    ...(lastExportedAt !== undefined ? { lastExportedAt } : {}),
    createdAt,
    updatedAt,
  };
}

function validateViewFilters(
  raw: unknown,
  label: string,
  errors: string[],
): SavedViewFilterConfig {
  if (!isRecord(raw)) {
    errors.push(`${label}: "filters" must be an object.`);
    return {};
  }
  const out: SavedViewFilterConfig = {};
  const libraryId = readOptionalString(raw, 'libraryId', `${label}.filters`, MAX_ID_LEN, errors);
  const sourceKey = readOptionalString(raw, 'sourceKey', `${label}.filters`, MAX_TITLE_LEN, errors);
  const collectionId = readOptionalString(raw, 'collectionId', `${label}.filters`, MAX_ID_LEN, errors);
  const tagId = readOptionalString(raw, 'tagId', `${label}.filters`, MAX_ID_LEN, errors);
  const query = readOptionalString(raw, 'query', `${label}.filters`, MAX_TITLE_LEN, errors);
  const contentType = readOptionalEnum(raw.contentType, CONTENT_TYPES, 'contentType', `${label}.filters`, errors);
  const watchStatus = readOptionalEnum(raw.watchStatus, WATCH_STATUSES, 'watchStatus', `${label}.filters`, errors);
  const sort = readOptionalEnum(raw.sort, VIEW_SORTS, 'sort', `${label}.filters`, errors);
  if (raw.archived !== undefined && raw.archived !== null) {
    if (typeof raw.archived === 'boolean') out.archived = raw.archived;
    else errors.push(`${label}.filters: "archived" must be a boolean.`);
  }
  if (raw.dateFrom !== undefined && raw.dateFrom !== null) {
    if (typeof raw.dateFrom === 'number' && Number.isFinite(raw.dateFrom)) out.dateFrom = raw.dateFrom;
    else errors.push(`${label}.filters: "dateFrom" must be a finite number.`);
  }
  if (raw.dateTo !== undefined && raw.dateTo !== null) {
    if (typeof raw.dateTo === 'number' && Number.isFinite(raw.dateTo)) out.dateTo = raw.dateTo;
    else errors.push(`${label}.filters: "dateTo" must be a finite number.`);
  }
  if (libraryId) out.libraryId = libraryId;
  if (sourceKey) out.sourceKey = sourceKey;
  if (collectionId) out.collectionId = collectionId;
  if (tagId) out.tagId = tagId;
  if (query) out.query = query;
  if (contentType) out.contentType = contentType;
  if (watchStatus) out.watchStatus = watchStatus;
  if (sort) out.sort = sort;
  return out;
}

/**
 * Validates raw JSON text against the v2 (current) or v1 (legacy) backup
 * contract without touching IndexedDB (DATABASE_SCHEMA §8.3).
 */
export function validateBackupJson(rawJson: string): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      errors: ['File is not valid JSON.'],
      warnings,
    };
  }

  if (!isRecord(parsed)) {
    return {
      valid: false,
      errors: ['Backup file root must be a JSON object.'],
      warnings,
    };
  }

  if (parsed.format !== BACKUP_FORMAT) {
    errors.push(`Unrecognised backup format. Expected "${BACKUP_FORMAT}".`);
  }

  const version = parsed.version;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    errors.push('Backup "version" must be an integer.');
  } else if (version < 1) {
    errors.push(`Unsupported backup version: ${version}.`);
  } else if (version > CURRENT_BACKUP_VERSION) {
    errors.push(
      `Backup version ${version} was created by a newer version of the extension (supported: ${CURRENT_BACKUP_VERSION}).`,
    );
  }

  const exportedAt = readTimestamp(parsed, 'exportedAt', 'backup', errors);
  const data = parsed.data;
  if (!isRecord(data)) {
    errors.push('Backup "data" must be an object.');
    return { valid: false, errors, warnings };
  }

  const sourceVersion =
    version === 1 || version === 2 ? (version as 1 | 2) : undefined;
  if (errors.length > 0 && !sourceVersion) {
    return { valid: false, errors, warnings };
  }

  const arrayKeys = [
    'items',
    'collections',
    'tags',
    'series',
    'itemTags',
    'itemCollections',
    ...(sourceVersion === 2 ? ['libraries', 'savedViews'] : []),
  ];
  for (const key of arrayKeys) {
    if (!Array.isArray(data[key])) {
      errors.push(`data.${key} must be an array.`);
    }
  }
  if (!('preferences' in data)) {
    errors.push('data.preferences must be present (object or null).');
  } else if (Array.isArray(data.preferences)) {
    errors.push('data.preferences must be an object or null, not an array.');
  }

  if (errors.length > 0) {
    return { valid: false, sourceVersion, errors, warnings };
  }

  const collections: Collection[] = [];
  for (const [index, entry] of (data.collections as unknown[]).entries()) {
    const label = `collections[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    const id = readRequiredString(entry, 'id', label, MAX_ID_LEN, errors);
    const name = readRequiredString(entry, 'name', label, MAX_TITLE_LEN, errors);
    const normalisedRaw = readRequiredString(entry, 'normalisedName', label, MAX_TITLE_LEN, errors);
    const createdAt = readTimestamp(entry, 'createdAt', label, errors);
    const updatedAt = readTimestamp(entry, 'updatedAt', label, errors);
    if (id && name && normalisedRaw && createdAt !== undefined && updatedAt !== undefined) {
      collections.push({
        id,
        name,
        normalisedName: normaliseNameKey(normalisedRaw),
        createdAt,
        updatedAt,
      });
    }
  }

  const tags: Tag[] = [];
  for (const [index, entry] of (data.tags as unknown[]).entries()) {
    const label = `tags[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    const id = readRequiredString(entry, 'id', label, MAX_ID_LEN, errors);
    const name = readRequiredString(entry, 'name', label, MAX_TITLE_LEN, errors);
    const normalisedRaw = readRequiredString(entry, 'normalisedName', label, MAX_TITLE_LEN, errors);
    const createdAt = readTimestamp(entry, 'createdAt', label, errors);
    if (id && name && normalisedRaw && createdAt !== undefined) {
      tags.push({
        id,
        name,
        normalisedName: normaliseNameKey(normalisedRaw),
        createdAt,
      });
    }
  }

  const series: Series[] = [];
  for (const [index, entry] of (data.series as unknown[]).entries()) {
    const label = `series[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    const id = readRequiredString(entry, 'id', label, MAX_ID_LEN, errors);
    const title = readRequiredString(entry, 'title', label, MAX_TITLE_LEN, errors);
    const thumbnailUrl = readOptionalString(entry, 'thumbnailUrl', label, MAX_URL_LEN, errors);
    if (thumbnailUrl && !parseHttpUrl(thumbnailUrl)) {
      errors.push(`${label}: "thumbnailUrl" must be a valid http/https URL.`);
    }
    const description = readOptionalString(entry, 'description', label, MAX_TEXT_LEN, errors);
    const sourceKey = readOptionalString(entry, 'sourceKey', label, MAX_TITLE_LEN, errors);
    const sourceName = readOptionalString(entry, 'sourceName', label, MAX_TITLE_LEN, errors);
    const sourceHostname = readOptionalString(entry, 'sourceHostname', label, MAX_TITLE_LEN, errors);
    const contentType = readEnum(entry.contentType, CONTENT_TYPES, 'contentType', label, errors);
    const createdAt = readTimestamp(entry, 'createdAt', label, errors);
    const updatedAt = readTimestamp(entry, 'updatedAt', label, errors);
    if (id && title && contentType && createdAt !== undefined && updatedAt !== undefined) {
      series.push({
        id,
        title,
        ...(thumbnailUrl ? { thumbnailUrl } : {}),
        ...(description ? { description } : {}),
        ...(sourceKey ? { sourceKey } : {}),
        ...(sourceName ? { sourceName } : {}),
        ...(sourceHostname ? { sourceHostname } : {}),
        contentType,
        createdAt,
        updatedAt,
      });
    }
  }

  const libraries: Library[] =
    sourceVersion === 1
      ? builtinLibrarySeeds(exportedAt ?? Date.now())
      : [];
  if (sourceVersion === 2) {
    for (const [index, entry] of (data.libraries as unknown[]).entries()) {
      const label = `libraries[${index}]`;
      if (!isRecord(entry)) {
        errors.push(`${label} must be an object.`);
        continue;
      }
      const id = readRequiredString(entry, 'id', label, MAX_ID_LEN, errors);
      const name = readRequiredString(entry, 'name', label, MAX_TITLE_LEN, errors);
      const normalisedRaw = readRequiredString(entry, 'normalisedName', label, MAX_TITLE_LEN, errors);
      const kind = readEnum(entry.kind, LIBRARY_KINDS, 'kind', label, errors);
      const builtinType = readEnum(entry.builtinType, BUILTIN_TYPES, 'builtinType', label, errors);
      const description = readOptionalString(entry, 'description', label, MAX_TEXT_LEN, errors);
      if (typeof entry.visible !== 'boolean') {
        errors.push(`${label}: "visible" must be a boolean.`);
      }
      const sortOrder = readOptionalNonNegInt(entry, 'sortOrder', label, errors);
      if (sortOrder === undefined) {
        errors.push(`${label}: "sortOrder" must be a non-negative integer.`);
      }
      const createdAt = readTimestamp(entry, 'createdAt', label, errors);
      const updatedAt = readTimestamp(entry, 'updatedAt', label, errors);
      if (
        id &&
        name &&
        normalisedRaw &&
        kind &&
        builtinType &&
        typeof entry.visible === 'boolean' &&
        sortOrder !== undefined &&
        createdAt !== undefined &&
        updatedAt !== undefined
      ) {
        libraries.push({
          id,
          name,
          normalisedName: normaliseNameKey(normalisedRaw),
          kind,
          builtinType,
          ...(description ? { description } : {}),
          visible: entry.visible,
          sortOrder,
          createdAt,
          updatedAt,
        });
      }
    }
  }

  const savedViews: SavedView[] =
    sourceVersion === 1
      ? systemSavedViewSeeds(exportedAt ?? Date.now())
      : [];
  if (sourceVersion === 2) {
    for (const [index, entry] of (data.savedViews as unknown[]).entries()) {
      const label = `savedViews[${index}]`;
      if (!isRecord(entry)) {
        errors.push(`${label} must be an object.`);
        continue;
      }
      const id = readRequiredString(entry, 'id', label, MAX_ID_LEN, errors);
      const name = readRequiredString(entry, 'name', label, MAX_TITLE_LEN, errors);
      const normalisedRaw = readRequiredString(entry, 'normalisedName', label, MAX_TITLE_LEN, errors);
      const kind = readEnum(entry.kind, SAVED_VIEW_KINDS, 'kind', label, errors);
      const builtinKey = readOptionalEnum(entry.builtinKey, SAVED_VIEW_KEYS, 'builtinKey', label, errors);
      if (typeof entry.visible !== 'boolean') {
        errors.push(`${label}: "visible" must be a boolean.`);
      }
      const filters = validateViewFilters(entry.filters, label, errors);
      const sortOrder = readOptionalNonNegInt(entry, 'sortOrder', label, errors);
      if (sortOrder === undefined) {
        errors.push(`${label}: "sortOrder" must be a non-negative integer.`);
      }
      const createdAt = readTimestamp(entry, 'createdAt', label, errors);
      const updatedAt = readTimestamp(entry, 'updatedAt', label, errors);
      if (
        id &&
        name &&
        normalisedRaw &&
        kind &&
        typeof entry.visible === 'boolean' &&
        sortOrder !== undefined &&
        createdAt !== undefined &&
        updatedAt !== undefined
      ) {
        savedViews.push({
          id,
          name,
          normalisedName: normaliseNameKey(normalisedRaw),
          kind,
          ...(builtinKey ? { builtinKey } : {}),
          visible: entry.visible,
          filters,
          sortOrder,
          createdAt,
          updatedAt,
        });
      }
    }
  }

  const items: SavedItem[] = [];
  const seenUrls = new Set<string>();
  const duplicateItemUrlsInFile: string[] = [];

  for (const [index, entry] of (data.items as unknown[]).entries()) {
    const label = `items[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    const id = readRequiredString(entry, 'id', label, MAX_ID_LEN, errors);
    const originalUrl = readRequiredString(entry, 'originalUrl', label, MAX_URL_LEN, errors);
    const parsedUrl = originalUrl ? parseHttpUrl(originalUrl) : null;
    if (originalUrl && !parsedUrl) {
      errors.push(`${label}: "originalUrl" must be a valid http/https URL.`);
    }
    const title = readRequiredString(entry, 'title', label, MAX_TITLE_LEN, errors);
    const description = readOptionalString(entry, 'description', label, MAX_TEXT_LEN, errors);
    const thumbnailUrl = readOptionalString(entry, 'thumbnailUrl', label, MAX_URL_LEN, errors);
    if (thumbnailUrl && !parseHttpUrl(thumbnailUrl)) {
      errors.push(`${label}: "thumbnailUrl" must be a valid http/https URL.`);
    }
    const creator = readOptionalString(entry, 'creator', label, MAX_TITLE_LEN, errors);
    const durationSeconds = readOptionalNonNegInt(entry, 'durationSeconds', label, errors);
    const sourceKey = readRequiredString(entry, 'sourceKey', label, MAX_TITLE_LEN, errors);
    const sourceName = readRequiredString(entry, 'sourceName', label, MAX_TITLE_LEN, errors);
    const sourceHostname = readRequiredString(entry, 'sourceHostname', label, MAX_TITLE_LEN, errors);
    const contentType = readEnum(entry.contentType, CONTENT_TYPES, 'contentType', label, errors);
    const watchStatus = readEnum(entry.watchStatus, WATCH_STATUSES, 'watchStatus', label, errors);
    if (typeof entry.isArchived !== 'boolean') {
      errors.push(`${label}: "isArchived" must be a boolean.`);
    }
    const notes = readOptionalString(entry, 'notes', label, MAX_TEXT_LEN, errors);
    const seriesId = readOptionalString(entry, 'seriesId', label, MAX_ID_LEN, errors);
    const seasonNumber = readOptionalNonNegInt(entry, 'seasonNumber', label, errors);
    const episodeNumber = readOptionalNonNegInt(entry, 'episodeNumber', label, errors);
    const releaseYear = readOptionalNonNegInt(entry, 'releaseYear', label, errors);
    const classificationConfidence = readOptionalEnum(
      entry.classificationConfidence,
      CONFIDENCES,
      'classificationConfidence',
      label,
      errors,
    );
    const classificationSource = readOptionalEnum(
      entry.classificationSource,
      CLASSIFICATION_SOURCES,
      'classificationSource',
      label,
      errors,
    );
    let classificationReasons: string[] | undefined;
    if (entry.classificationReasons !== undefined && entry.classificationReasons !== null) {
      if (
        Array.isArray(entry.classificationReasons) &&
        entry.classificationReasons.every((reason) => typeof reason === 'string')
      ) {
        classificationReasons = entry.classificationReasons as string[];
      } else {
        errors.push(`${label}: "classificationReasons" must be an array of strings.`);
      }
    }
    const libraryIdRaw =
      sourceVersion === 2
        ? readRequiredString(entry, 'libraryId', label, MAX_ID_LEN, errors)
        : readOptionalString(entry, 'libraryId', label, MAX_ID_LEN, errors);

    // Rule 6: episode fields require a series.
    if (!seriesId && (seasonNumber !== undefined || episodeNumber !== undefined)) {
      errors.push(`${label}: seasonNumber/episodeNumber require a seriesId.`);
    }

    const createdAt = readTimestamp(entry, 'createdAt', label, errors);
    const updatedAt = readTimestamp(entry, 'updatedAt', label, errors);

    if (
      id &&
      originalUrl &&
      parsedUrl &&
      title &&
      sourceKey &&
      sourceName &&
      sourceHostname &&
      contentType &&
      watchStatus &&
      typeof entry.isArchived === 'boolean' &&
      createdAt !== undefined &&
      updatedAt !== undefined
    ) {
      const normalisedUrl = normaliseUrl(parsedUrl);
      if (seenUrls.has(normalisedUrl)) {
        duplicateItemUrlsInFile.push(normalisedUrl);
      } else {
        seenUrls.add(normalisedUrl);
      }
      const libraryId =
        libraryIdRaw ?? builtinLibraryIdForType(contentType === 'other' ? 'bookmark' : contentType);
      items.push({
        id,
        originalUrl,
        normalisedUrl,
        title,
        ...(description ? { description } : {}),
        ...(thumbnailUrl ? { thumbnailUrl } : {}),
        ...(creator ? { creator } : {}),
        ...(durationSeconds !== undefined ? { durationSeconds } : {}),
        sourceKey,
        sourceName,
        sourceHostname,
        contentType,
        libraryId,
        watchStatus,
        isArchived: entry.isArchived,
        ...(notes ? { notes } : {}),
        ...(seriesId ? { seriesId } : {}),
        ...(seasonNumber !== undefined ? { seasonNumber } : {}),
        ...(episodeNumber !== undefined ? { episodeNumber } : {}),
        ...(releaseYear !== undefined ? { releaseYear } : {}),
        ...(classificationConfidence ? { classificationConfidence } : {}),
        ...(classificationReasons ? { classificationReasons } : {}),
        ...(classificationSource ? { classificationSource } : {}),
        createdAt,
        updatedAt,
      });
    }
  }

  const itemTags: ItemTag[] = [];
  for (const [index, entry] of (data.itemTags as unknown[]).entries()) {
    const label = `itemTags[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    const itemId = readRequiredString(entry, 'itemId', label, MAX_ID_LEN, errors);
    const tagId = readRequiredString(entry, 'tagId', label, MAX_ID_LEN, errors);
    const origin = readEnum(entry.origin, TAG_ORIGINS, 'origin', label, errors);
    const createdAt = readTimestamp(entry, 'createdAt', label, errors);
    if (itemId && tagId && origin && createdAt !== undefined) {
      itemTags.push({ itemId, tagId, origin, createdAt });
    }
  }

  const itemCollections: ItemCollection[] = [];
  for (const [index, entry] of (data.itemCollections as unknown[]).entries()) {
    const label = `itemCollections[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    const itemId = readRequiredString(entry, 'itemId', label, MAX_ID_LEN, errors);
    const collectionId = readRequiredString(entry, 'collectionId', label, MAX_ID_LEN, errors);
    const createdAt = readTimestamp(entry, 'createdAt', label, errors);
    if (itemId && collectionId && createdAt !== undefined) {
      itemCollections.push({ itemId, collectionId, createdAt });
    }
  }

  const preferences = validatePreferences(data.preferences, errors);

  // Relationship & uniqueness checks (DATABASE_SCHEMA §8.3).
  const itemIds = validateIdArrayUniqueness(items, 'items', errors);
  const collectionIds = validateIdArrayUniqueness(collections, 'collections', errors);
  const tagIds = validateIdArrayUniqueness(tags, 'tags', errors);
  const seriesIds = validateIdArrayUniqueness(series, 'series', errors);
  const libraryIds = validateIdArrayUniqueness(libraries, 'libraries', errors);
  validateIdArrayUniqueness(savedViews, 'savedViews', errors);

  validateUniqueNormalisedName(collections, 'collections', errors);
  validateUniqueNormalisedName(tags, 'tags', errors);
  validateUniqueNormalisedName(libraries, 'libraries', errors);
  validateUniqueNormalisedName(savedViews, 'savedViews', errors);

  const seenItemTagKeys = new Set<string>();
  for (const row of itemTags) {
    const key = `${row.itemId}\0${row.tagId}`;
    if (seenItemTagKeys.has(key)) {
      errors.push(`itemTags: duplicate pair (${row.itemId}, ${row.tagId}).`);
    } else {
      seenItemTagKeys.add(key);
    }
    if (!itemIds.has(row.itemId)) {
      errors.push(`itemTags: unknown itemId "${row.itemId}".`);
    }
    if (!tagIds.has(row.tagId)) {
      errors.push(`itemTags: unknown tagId "${row.tagId}".`);
    }
  }

  const seenItemCollectionKeys = new Set<string>();
  for (const row of itemCollections) {
    const key = `${row.itemId}\0${row.collectionId}`;
    if (seenItemCollectionKeys.has(key)) {
      errors.push(`itemCollections: duplicate pair (${row.itemId}, ${row.collectionId}).`);
    } else {
      seenItemCollectionKeys.add(key);
    }
    if (!itemIds.has(row.itemId)) {
      errors.push(`itemCollections: unknown itemId "${row.itemId}".`);
    }
    if (!collectionIds.has(row.collectionId)) {
      errors.push(`itemCollections: unknown collectionId "${row.collectionId}".`);
    }
  }

  for (const item of items) {
    if (item.seriesId && !seriesIds.has(item.seriesId)) {
      errors.push(`items: "${item.id}" references unknown seriesId "${item.seriesId}".`);
    }
    if (!libraryIds.has(item.libraryId)) {
      errors.push(`items: "${item.id}" references unknown libraryId "${item.libraryId}".`);
    }
  }

  if (duplicateItemUrlsInFile.length > 0) {
    warnings.push(
      `${duplicateItemUrlsInFile.length} duplicate URL(s) found inside the backup file. Merge keeps the first occurrence; Replace requires unique URLs.`,
    );
  }
  if (sourceVersion === 1) {
    warnings.push(
      'Legacy v1 backup detected — built-in libraries and default views will be created automatically.',
    );
  }

  if (errors.length > 0 || !sourceVersion || exportedAt === undefined) {
    return { valid: false, sourceVersion, errors, warnings };
  }

  const validated: ValidatedBackupData = {
    sourceVersion,
    exportedAt: new Date(exportedAt).toISOString(),
    items,
    collections,
    tags,
    series,
    itemTags,
    itemCollections,
    libraries,
    savedViews,
    preferences,
    duplicateItemUrlsInFile,
  };

  return {
    valid: true,
    sourceVersion,
    exportedAt: validated.exportedAt,
    data: validated,
    errors: [],
    warnings,
  };
}
