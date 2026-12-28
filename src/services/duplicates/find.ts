import type { PersonalLibraryDatabase } from '../../db/database';
import { db as defaultDb } from '../../db/database';
import type { SavedItem } from '../../types/entities';
import { parseHttpUrl } from '../../utils/url';
import { normaliseUrl } from '../url/normalise';

/** Look up an existing item by its normalised URL key (Phase 1 generic
 * normalisation; provider equivalence arrives in Phase 2). */
export async function findByNormalisedUrl(
  normalisedUrl: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem | undefined> {
  return database.items.where('normalisedUrl').equals(normalisedUrl).first();
}

export async function findByUrl(
  urlString: string,
  database: PersonalLibraryDatabase = defaultDb,
): Promise<SavedItem | undefined> {
  const parsed = parseHttpUrl(urlString);
  if (!parsed) return undefined;
  return findByNormalisedUrl(normaliseUrl(parsed), database);
}
