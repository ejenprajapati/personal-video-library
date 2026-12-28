import { describe, expect, it } from 'vitest';
import { deriveSource } from './deriveSource';

describe('deriveSource', () => {
  it('maps YouTube host variants to one source', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=abc',
      'https://m.youtube.com/watch?v=abc',
      'https://music.youtube.com/watch?v=abc',
      'https://youtu.be/abc',
    ]) {
      const source = deriveSource(new URL(url));
      expect(source).toMatchObject({ sourceKey: 'youtube', sourceName: 'YouTube' });
    }
  });

  it('maps other registered hosts', () => {
    expect(deriveSource(new URL('https://www.netflix.com/title/1'))).toMatchObject({
      sourceKey: 'netflix',
      sourceName: 'Netflix',
    });
  });

  it('derives a generic source from the hostname sans www', () => {
    expect(deriveSource(new URL('https://www.kisskh.me/drama/123'))).toMatchObject({
      sourceKey: 'kisskh.me',
      sourceName: 'Kisskh',
      sourceHostname: 'kisskh.me',
    });
  });

  it('does not collapse unknown subdomains', () => {
    expect(deriveSource(new URL('https://m.example.com/watch'))).toMatchObject({
      sourceKey: 'm.example.com',
    });
    expect(deriveSource(new URL('https://example.com/watch'))).toMatchObject({
      sourceKey: 'example.com',
    });
  });
});
