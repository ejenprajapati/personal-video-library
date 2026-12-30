import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardApp from './DashboardApp';
import { db } from '../db/database';
import { saveItem } from '../db/services/items';
import { createCollection, setItemCollection } from '../db/services/collections';
import { updatePreferences } from '../db/services/preferences';

/**
 * Responsive navigation regressions (Phase 2.1.1 Task B). jsdom has no
 * layout/CSS, so viewport behaviour is driven through a matchMedia mock
 * and asserted on rendered structure/ARIA — real pixel overflow checks
 * remain manual (see HANDOFF).
 */

let viewportWidth = 1440;

function installMatchMedia() {
  const matchMedia = vi.fn((query: string) => {
    const min = /\(min-width:\s*([\d.]+)px\)/.exec(query);
    const max = /\(max-width:\s*([\d.]+)px\)/.exec(query);
    const matches =
      (min ? viewportWidth >= Number(min[1]) : true) &&
      (max ? viewportWidth <= Number(max[1]) : true);
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    };
  });
  vi.stubGlobal('matchMedia', matchMedia);
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: matchMedia,
  });
}

async function seed() {
  await Promise.all(db.tables.map((t) => t.clear()));
  await updatePreferences({ sidebarCollapsed: false, theme: 'system', viewMode: 'grid' });
  const item = await saveItem({
    originalUrl: 'https://www.youtube.com/watch?v=nav123',
    title: 'Nav Video',
    fromPage: true,
  });
  const collection = await createCollection('Learning');
  await setItemCollection(item.itemId, collection.id, true);
  return { item, collection };
}

beforeEach(async () => {
  viewportWidth = 1440;
  installMatchMedia();
  await seed();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.style.overflow = '';
});

describe('responsive dashboard navigation', () => {
  it('desktop wide: expanded by default; collapse shows icon rail and persists', async () => {
    viewportWidth = 1440;
    const view = render(<DashboardApp />);

    const collapse = await screen.findByRole('button', { name: 'Collapse sidebar' });
    expect(screen.getAllByText('All Saved').length).toBeGreaterThan(0);
    expect(screen.getByText('Sources')).toBeTruthy();

    fireEvent.click(collapse);
    // Collapsed rail: expand control + icon-only nav (aria-labelled).
    expect(await screen.findByRole('button', { name: 'Expand sidebar' })).toBeTruthy();
    expect(screen.queryByText('Sources')).toBeNull();
    expect(await screen.findByRole('button', { name: 'YouTube' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Light' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dark' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'System' })).toBeTruthy();

    view.unmount();
    render(<DashboardApp />);
    // Persisted preference survives remount (reload).
    expect(
      await screen.findByRole('button', { name: 'Expand sidebar' }),
    ).toBeTruthy();
  });

  it('desktop compact band (1024–1279) auto-collapses when no preference is set', async () => {
    viewportWidth = 1100;
    render(<DashboardApp />);
    expect(
      await screen.findByRole('button', { name: 'Expand sidebar' }),
    ).toBeTruthy();

    // Explicit expand wins over the auto-compact default.
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(
      await screen.findByRole('button', { name: 'Collapse sidebar' }),
    ).toBeTruthy();
  });

  it('mobile: hamburger opens drawer with all destinations; navigation closes it', async () => {
    viewportWidth = 390;
    render(<DashboardApp />);
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const drawer = await screen.findByRole('dialog', { name: 'Navigation' });
    expect(within(drawer).getByText('All Saved')).toBeTruthy();
    expect(within(drawer).getByText('Sources')).toBeTruthy();
    expect(within(drawer).getByText('Collections')).toBeTruthy();
    expect(within(drawer).getByLabelText('Video URL')).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(await within(drawer).findByRole('button', { name: /YouTube/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    });
    expect(screen.getByRole('heading', { name: 'YouTube' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('');
  });

  it('mobile drawer closes on Escape and on outside click, restoring scroll', async () => {
    viewportWidth = 390;
    render(<DashboardApp />);

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(await screen.findByRole('dialog', { name: 'Navigation' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    });
    expect(document.body.style.overflow).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(await screen.findByRole('dialog', { name: 'Navigation' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('mobile-nav-overlay'));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    });
  });

  it('navigation and selection mode still work after viewport switch to mobile', async () => {
    viewportWidth = 1440;
    const first = render(<DashboardApp />);
    fireEvent.click(await screen.findByRole('button', { name: /YouTube/ }));
    expect(await screen.findByText('Nav Video')).toBeTruthy();
    first.unmount();

    viewportWidth = 390;
    installMatchMedia();
    render(<DashboardApp />);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const drawer = await screen.findByRole('dialog', { name: 'Navigation' });
    fireEvent.click(await within(drawer).findByRole('button', { name: /^Learning/ }));
    expect(await screen.findByText('Nav Video')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByLabelText('Select Nav Video'));
    expect(screen.getByText('1 selected')).toBeTruthy();
  });

  it('clears previous library/view filters when navigating to All Saved or Sources', async () => {
    // Add a completed bookmark on YouTube alongside the seeded want-to-watch video.
    await saveItem({
      originalUrl: 'https://www.youtube.com/watch?v=nav456',
      title: 'Completed YT Bookmark',
      contentTypeHint: 'bookmark',
      watchStatus: 'completed',
      fromPage: true,
    });
    viewportWidth = 1440;
    render(<DashboardApp />);

    // Enter Videos library -> only Nav Video is shown.
    fireEvent.click(await screen.findByRole('button', { name: /^Videos/ }));
    expect(await screen.findByRole('heading', { name: 'Videos' })).toBeTruthy();
    expect(await screen.findByText('Nav Video')).toBeTruthy();
    expect(screen.queryByText('Completed YT Bookmark')).toBeNull();

    // All Saved resets filters and shows both items again.
    fireEvent.click(screen.getByRole('button', { name: /^All Saved/ }));
    expect(await screen.findByRole('heading', { name: 'All Saved' })).toBeTruthy();
    expect(await screen.findByText('Nav Video')).toBeTruthy();
    expect(await screen.findByText('Completed YT Bookmark')).toBeTruthy();

    // Enter Videos -> switch to YouTube source -> shows ALL YouTube items.
    fireEvent.click(screen.getByRole('button', { name: /^Videos/ }));
    expect(await screen.findByRole('heading', { name: 'Videos' })).toBeTruthy();
    expect(await screen.findByText('Nav Video')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^YouTube/ }));
    expect(await screen.findByRole('heading', { name: 'YouTube' })).toBeTruthy();
    expect(await screen.findByText('Nav Video')).toBeTruthy();
    expect(await screen.findByText('Completed YT Bookmark')).toBeTruthy();

    // Enter Want to Watch view -> switch to YouTube source -> shows ALL YouTube items.
    fireEvent.click(await screen.findByRole('button', { name: 'Want to Watch' }));
    expect(await screen.findByRole('heading', { name: 'Want to Watch' })).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText('Completed YT Bookmark')).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: /^YouTube/ }));
    expect(await screen.findByRole('heading', { name: 'YouTube' })).toBeTruthy();
    expect(await screen.findByText('Nav Video')).toBeTruthy();
    expect(await screen.findByText('Completed YT Bookmark')).toBeTruthy();
  });
});
