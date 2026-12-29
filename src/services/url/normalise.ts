/**
 * Conservative URL normalisation for duplicate detection (ARCHITECTURE §8).
 *
 * Generic steps apply to every site. Provider canonicalisation is a small
 * tested registry: YouTube watch/shorts/live/youtu.be URLs for the same
 * video ID collapse to one key, dropping YouTube-only `si`/`t` params.
 * `si` is deliberately NOT a generic tracking parameter: on unrelated sites
 * it can identify content, so it is preserved there.
 */

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

function isYouTubeHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube.com') ||
    host.endsWith('.youtube-nocookie.com')
  );
}

/**
 * YouTube-specific canonicalisation (registry entry): watch?v=, /shorts/<id>,
 * /live/<id>, and youtu.be/<id> all map to https://youtube.com/watch?v=<id>.
 * Share/timestamp params (si, t) are dropped here ONLY — never generically.
 * Returns null for non-video YouTube URLs (playlists, home, …), which then
 * go through generic normalisation.
 */
export function canonicaliseYouTube(url: URL): string | null {
  if (!isYouTubeHost(url.hostname)) return null;
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') {
    id = segments[0] ?? null;
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v');
  } else if (segments[0] === 'shorts' || segments[0] === 'live') {
    id = segments[1] ?? null;
  }
  if (!id || !YOUTUBE_ID_PATTERN.test(id)) return null;
  return `https://youtube.com/watch?v=${id}`;
}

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

  // Provider canonicalisation first (YouTube video URLs collapse to one key).
  const canonical = canonicaliseYouTube(url);
  if (canonical) return canonical;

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
