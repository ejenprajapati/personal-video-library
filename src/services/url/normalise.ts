/**
 * Conservative URL normalisation for duplicate detection (ARCHITECTURE §8).
 *
 * Phase 1 implements the generic steps only. Provider canonicalisation
 * (YouTube watch/shorts/live/youtu.be equivalence, YouTube-only `si`/`t`
 * handling) is a Phase 2 registry entry. `si` is deliberately NOT a generic
 * tracking parameter: on unrelated sites it can identify content.
 */

const GENERIC_TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'igshid',
]);

function isGenericTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('utm_') || GENERIC_TRACKING_PARAMS.has(lower);
}

/**
 * Returns the dedupe key for a URL. The original URL is always stored
 * verbatim separately; this key is used ONLY for duplicate detection.
 * Throws on unparseable input — callers validate with parseHttpUrl first.
 */
export function normaliseUrl(input: string | URL): string {
  const url = typeof input === 'string' ? new URL(input) : new URL(input.href);

  // Drop explicit default ports for the original scheme, then treat
  // http/https as equivalent in the key.
  if (
    (url.protocol === 'http:' && url.port === '80') ||
    (url.protocol === 'https:' && url.port === '443')
  ) {
    url.port = '';
  }
  url.protocol = 'https:';

  // Host: lower-cased by the URL parser; strip a leading www. in the key.
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');

  // Path: strip trailing slashes (except root). Never decode escapes or
  // change case — paths may be case-sensitive and %2F is not '/'.
  if (url.pathname.length > 1) {
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  }

  // Query: remove generic tracking params only, then sort for stability.
  // Every other parameter (including `si` and multi-valued keys) is kept.
  const keys = [...new Set([...url.searchParams.keys()])];
  for (const key of keys) {
    if (isGenericTrackingParam(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();

  // Fragment: drop plain/timestamp fragments; keep route-like fragments
  // ('#/…') because some apps encode the content path there.
  if (!url.hash.startsWith('#/')) {
    url.hash = '';
  }

  return url.toString();
}
