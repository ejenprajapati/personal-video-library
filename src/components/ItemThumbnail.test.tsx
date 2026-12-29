import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ItemThumbnail from './ItemThumbnail';

describe('ItemThumbnail (Phase 2.1)', () => {
  it('renders the stored thumbnail URL', () => {
    const { container } = render(
      <ItemThumbnail
        item={{
          thumbnailUrl: 'https://img.example.com/t.jpg',
          originalUrl: 'https://example.com/watch',
          sourceName: 'Example',
          title: 'T',
        }}
      />,
    );
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'https://img.example.com/t.jpg',
    );
  });

  it('derives the YouTube thumbnail for existing records missing one', () => {
    const { container } = render(
      <ItemThumbnail
        item={{
          originalUrl: 'https://www.youtube.com/shorts/abc123_-X',
          sourceName: 'YouTube',
          title: 'Short',
        }}
      />,
    );
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi/abc123_-X/hqdefault.jpg',
    );
  });

  it('falls back to the source placeholder when the image fails to load', () => {
    const { container } = render(
      <ItemThumbnail
        item={{
          thumbnailUrl: 'https://img.example.com/broken.jpg',
          originalUrl: 'https://example.com/watch',
          sourceName: 'Example',
          title: 'T',
        }}
      />,
    );
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    fireEvent.error(img!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('E')).toBeTruthy();
  });

  it('shows the placeholder when no valid thumbnail exists', () => {
    const { container } = render(
      <ItemThumbnail
        item={{
          thumbnailUrl: 'javascript:alert(1)',
          originalUrl: 'https://example.com/watch',
          sourceName: 'Example',
          title: 'T',
        }}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('E')).toBeTruthy();
  });
});
