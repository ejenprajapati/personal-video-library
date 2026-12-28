/** URL boundary validation: only http/https is ever saved or rendered. */

export function parseHttpUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return parsed;
}

export function isSafeHttpUrl(value: unknown): boolean {
  return parseHttpUrl(value) !== null;
}
