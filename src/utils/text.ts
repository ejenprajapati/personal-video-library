/** Pure text helpers shared by extraction, tags, names, and fallbacks. */

export function collapseWhitespace(value: string): string {
  let cleaned = '';
  for (const ch of value) {
    // Control characters (including NUL) become spaces, never survive.
    cleaned += ch.charCodeAt(0) < 32 ? ' ' : ch;
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

/** Trim/collapse untrusted text; empty becomes undefined (never ''). */
export function cleanText(value: string | null | undefined): string | undefined {
  if (value == null) return undefined;
  const cleaned = collapseWhitespace(value);
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Identity key for names: lower-cased, whitespace-collapsed. */
export function normaliseNameKey(value: string): string {
  return collapseWhitespace(value).toLowerCase();
}

export function hostnameLabel(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  const first = host.split('.')[0] ?? host;
  const words = first.replace(/[-_]+/g, ' ').trim();
  return words.length > 0 ? words.charAt(0).toUpperCase() + words.slice(1) : host;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Human-ish label from a URL path segment, e.g. 'lofi-beats' -> 'Lofi beats'. */
export function prettifyPathSegment(segment: string): string {
  const words = collapseWhitespace(safeDecode(segment).replace(/[-_+.]+/g, ' '));
  return words.length > 0 ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

/**
 * Fallback title when no user/extraction title exists: prettified last
 * meaningful path segment, else the hostname label. A purely numeric or
 * single-token segment (an ID, or 'watch') is not a title.
 */
export function titleFallbackFromUrl(url: URL): string {
  const segments = url.pathname.split('/').filter((s) => s.length > 0);
  const last = segments[segments.length - 1];
  if (last) {
    const candidate = prettifyPathSegment(last);
    const words = candidate.split(/\s+/).filter(Boolean);
    const hasLetters = /[A-Za-z]/.test(candidate);
    if (hasLetters && words.length >= 2) return candidate;
  }
  return hostnameLabel(url.hostname);
}
