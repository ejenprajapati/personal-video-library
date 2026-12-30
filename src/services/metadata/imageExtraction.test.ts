import { describe, expect, it } from 'vitest';
import { extractUniversalThumbnail } from './imageExtraction';

function page(head: string, body = '') {
  document.head.innerHTML = head;
  document.body.innerHTML = body;
  return document;
}

describe('universal thumbnail extraction', () => {
  it('extracts og:image variants and resolves relative URLs', () => {
    const doc = page('<meta property="og:image" content="/posters/film.jpg" />');
    expect(extractUniversalThumbnail(doc, 'https://example.com/movie/1')).toBe(
      'https://example.com/posters/film.jpg',
    );
  });

  it('supports og:image:url and secure_url', () => {
    const doc = page(`
      <meta property="og:image:url" content="https://img.example.com/url.jpg" />
      <meta property="og:image:secure_url" content="https://img.example.com/secure.jpg" />
    `);
    expect(extractUniversalThumbnail(doc, 'https://example.com/movie/1')).toBe(
      'https://img.example.com/secure.jpg',
    );
  });

  it('supports Twitter images', () => {
    const doc = page('<meta name="twitter:image:src" content="https://img.example.com/twitter.jpg" />');
    expect(extractUniversalThumbnail(doc, 'https://example.com/a')).toBe(
      'https://img.example.com/twitter.jpg',
    );
  });

  it('extracts image/url/contentUrl from JSON-LD strings, objects and arrays', () => {
    const doc = page(`
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Movie',
        name: 'Film',
        image: [
          { '@type': 'ImageObject', url: '/poster.jpg' },
          'https://img.example.com/array.jpg',
        ],
      })}</script>
    `);
    expect(extractUniversalThumbnail(doc, 'https://example.com/movie')).toBe(
      'https://example.com/poster.jpg',
    );
  });

  it('falls back to a conservative main-content DOM image', () => {
    const doc = page('', '<main><img src="/posters/content.jpg" alt="Poster" /></main>');
    expect(extractUniversalThumbnail(doc, 'https://example.com/episode')).toBe(
      'https://example.com/posters/content.jpg',
    );
  });

  it('rejects unsafe, malformed and tracking-pixel URLs', () => {
    const doc = page(`
      <meta property="og:image" content="javascript:alert(1)" />
      <meta name="twitter:image" content="data:image/png;base64,AAAA" />
      <meta itemprop="image" content="/images/tracking-pixel.gif" />
    `);
    expect(extractUniversalThumbnail(doc, 'https://example.com/a')).toBeUndefined();
  });

  it('accepts CDN URLs without file extensions and with query params', () => {
    const doc = page('<meta property="og:image" content="https://cdn.example.com/image?id=42&width=900" />');
    expect(extractUniversalThumbnail(doc, 'https://example.com/a')).toBe(
      'https://cdn.example.com/image?id=42&width=900',
    );
  });

  it('handles missing metadata without throwing', () => {
    expect(extractUniversalThumbnail(page('<title>No image</title>'), 'https://example.com/a')).toBeUndefined();
  });
});
