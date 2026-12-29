import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import DashboardApp from './DashboardApp';
import { db } from '../db/database';
import { saveItem } from '../db/services/items';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveItem({
    originalUrl: 'https://example.com/long-title',
    title:
      'A very long descriptive video title that should remain on at most two lines while the action row stays aligned at the bottom',
    thumbnailUrl: 'https://img.example.com/thumb.jpg',
  });
  await saveItem({
    originalUrl: 'https://example.com/short',
    title: 'Short',
  });
});

describe('Dashboard card consistency', () => {
  it('uses equal-grid-row sizing, a 16:9 thumbnail wrapper, clamped title, and bottom actions', async () => {
    const { container } = render(<DashboardApp />);
    await screen.findByText('Short');

    const grid = container.querySelector('ul.grid');
    expect(grid?.className).toContain('auto-rows-fr');

    const cards = [...container.querySelectorAll('li')].filter((node) =>
      node.textContent?.includes('Open'),
    );
    expect(cards.length).toBe(2);

    for (const card of cards) {
      expect(card.className).toContain('flex');
      expect(card.className).toContain('h-full');
      expect(card.className).toContain('flex-col');

      const thumb = card.querySelector('.aspect-video');
      expect(thumb).toBeTruthy();
      expect(card.querySelector('h3')?.className).toContain('line-clamp-2');
      expect(card.querySelector('p.text-xs')?.className).toContain('line-clamp-1');

      const action = [...card.querySelectorAll('div')].find((div) =>
        div.className.includes('mt-auto'),
      );
      expect(action?.className).toContain('mt-auto');
    }
  });

  it('real and fallback thumbnails use the same aspect-video wrapper', async () => {
    const { container } = render(<DashboardApp />);
    await screen.findByText('Short');
    const wrappers = [...container.querySelectorAll('.aspect-video')];
    expect(wrappers.length).toBeGreaterThanOrEqual(2);
    for (const wrapper of wrappers) {
      expect(wrapper.className).toContain('aspect-video');
    }
  });
});
