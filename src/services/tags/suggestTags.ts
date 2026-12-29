import { normaliseNameKey } from '../../utils/text';
import { TOPIC_RULES } from './rules/topics';
import { GENERIC_TAG_STOPLIST, STOPWORDS } from './rules/stopwords';

/**
 * Deterministic local smart-tag suggestions (ARCHITECTURE §10, SPEC FR-17).
 *
 * Pure and synchronous: same metadata in → same suggestions out. Uses the
 * versioned phrase dictionary (title ×3, creator ×2, description ×1) plus
 * frequency-scored free tokens from the title. Output is capped (default
 * 5), de-duplicated, excludes existing tags/stopwords/source noise, and is
 * NEVER persisted — the user accepts or rejects each suggestion, and only
 * accepted tags are stored (with origin 'suggested').
 */

export interface SuggestTagsInput {
  title?: string;
  description?: string;
  creator?: string;
  sourceName?: string;
  sourceHostname?: string;
  contentType?: string;
  existingTagNames?: string[];
}

export interface SuggestTagsOptions {
  enabled?: boolean;
  limit?: number;
}

const FIELD_WEIGHTS = { title: 3, creator: 2, description: 1 } as const;
const FREE_TOKEN_THRESHOLD = 2;

interface ScoredTag {
  display: string;
  score: number;
  order: number;
}

/** Lower-case, strip diacritics, and collapse punctuation to spaces. */
export function normaliseForMatching(value: string | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9.+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(normalised: string): string[] {
  const matches = normalised.match(/[a-z0-9][a-z0-9.+#-]*[a-z0-9+#]|[a-z0-9]/g) ?? [];
  return matches
    .map((token) => token.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((token) => token.length > 0);
}

function phraseInText(paddedText: string, normalisedPhrase: string): boolean {
  if (!normalisedPhrase) return false;
  return paddedText.includes(` ${normalisedPhrase} `);
}

export function suggestTags(
  input: SuggestTagsInput,
  options: SuggestTagsOptions = {},
): string[] {
  if (options.enabled === false) return [];
  const limit = Math.max(0, options.limit ?? 5);
  if (limit === 0) return [];

  const existing = new Set(
    (input.existingTagNames ?? []).map((name) => normaliseNameKey(name)),
  );
  const sourceWords = new Set([
    ...tokenize(normaliseForMatching(input.sourceName)),
    ...tokenize(normaliseForMatching(input.sourceHostname)),
  ]);

  const texts = {
    title: normaliseForMatching(input.title),
    description: normaliseForMatching(input.description),
    creator: normaliseForMatching(input.creator),
  };
  const padded = {
    title: ` ${texts.title} `,
    description: ` ${texts.description} `,
    creator: ` ${texts.creator} `,
  };

  const scored = new Map<string, ScoredTag>();
  let orderCounter = 0;
  const addScore = (display: string, score: number): void => {
    const key = normaliseNameKey(display);
    if (existing.has(key)) return;
    const current = scored.get(key);
    if (current) {
      current.score += score;
    } else {
      scored.set(key, { display, score, order: orderCounter++ });
    }
  };

  // 1) Phrase dictionary: whole-phrase matches, field-weighted.
  const coveredTokens = new Set<string>();
  for (const rule of TOPIC_RULES) {
    let ruleScore = 0;
    let matchedPhraseTokens: string[] = [];
    for (const phrase of rule.phrases) {
      const normalisedPhrase = normaliseForMatching(phrase);
      const phraseTokens = tokenize(normalisedPhrase);
      let phraseScore = 0;
      if (phraseInText(padded.title, normalisedPhrase)) {
        phraseScore += FIELD_WEIGHTS.title;
        matchedPhraseTokens = phraseTokens;
      }
      if (phraseInText(padded.creator, normalisedPhrase)) {
        phraseScore += FIELD_WEIGHTS.creator;
      }
      if (phraseInText(padded.description, normalisedPhrase)) {
        phraseScore += FIELD_WEIGHTS.description;
      }
      ruleScore += phraseScore;
    }
    if (ruleScore > 0) {
      const weight = rule.weight ?? 1;
      for (const tag of rule.tags) addScore(tag, ruleScore * weight);
      for (const token of matchedPhraseTokens) coveredTokens.add(token);
    }
  }

  // 2) Free tokens from the title (creator/description at lower weight),
  //    skipping stopwords, generic words, source noise, and any token
  //    already covered by a matched dictionary phrase.
  const tokenStats = new Map<string, { score: number; order: number }>();
  const visit = (text: string, weightPerOccurrence: number, baseOrder: number): void => {
    tokenize(text).forEach((token, index) => {
      if (token.length < 3) return;
      if (STOPWORDS.has(token) || GENERIC_TAG_STOPLIST.has(token)) return;
      if (sourceWords.has(token) || coveredTokens.has(token)) return;
      const current = tokenStats.get(token);
      if (current) current.score += weightPerOccurrence;
      else tokenStats.set(token, { score: weightPerOccurrence, order: baseOrder + index });
    });
  };
  visit(texts.title, 2, 0);
  visit(texts.creator, 1, 10_000);
  visit(texts.description, 1, 20_000);
  for (const [token, stats] of tokenStats) {
    if (stats.score >= FREE_TOKEN_THRESHOLD) addScore(token, stats.score);
  }

  return [...scored.values()]
    .filter((entry) => !existing.has(normaliseNameKey(entry.display)))
    .sort((a, b) => b.score - a.score || a.order - b.order || a.display.localeCompare(b.display))
    .slice(0, limit)
    .map((entry) => entry.display);
}
