import { describe, expect, it } from 'vitest';
import { normaliseUrl } from './normalise';

describe('normaliseUrl (Phase 1 generic steps)', () => {
  it('removes generic tracking params and sorts the rest', () => {
    expect(
      normaliseUrl('https://example.com/watch?episode=2&utm_source=x&WATCH=1&fbclid=abc'),
    ).toBe('https://example.com/watch?WATCH=1&episode=2');
  });

  it('preserves si and other meaningful params on unrelated sites', () => {
    const key = normaliseUrl('https://example.com/play?si=session-123&episode=2');
    expect(key).toContain('si=session-123');
    expect(key).toContain('episode=2');
  });

  it('treats http/https, www, default port, and trailing slash as equal', () => {
    const a = normaliseUrl('http://www.example.com:80/watch/?b=1&a=2');
    const b = normaliseUrl('https://example.com/watch?a=2&b=1');
    expect(a).toBe(b);
  });

  it('keeps path case and percent-escapes intact', () => {
    expect(normaliseUrl('https://example.com/Watch/%2FPath')).toBe(
      'https://example.com/Watch/%2FPath',
    );
  });

  it('drops plain fragments but keeps route-like fragments', () => {
    expect(normaliseUrl('https://example.com/watch?v=1#t=30s')).toBe(
      'https://example.com/watch?v=1',
    );
    expect(normaliseUrl('https://app.example.com/#/watch/42')).toBe(
      'https://app.example.com/#/watch/42',
    );
  });

  it('keeps different identity params distinct', () => {
    expect(normaliseUrl('https://example.com/play?episode=1')).not.toBe(
      normaliseUrl('https://example.com/play?episode=2'),
    );
  });
});
