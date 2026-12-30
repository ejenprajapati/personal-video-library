import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import DashboardApp from './DashboardApp';
import { db } from '../db/database';
import { saveItem } from '../db/services/items';
import { queryPreferences } from '../db/services/preferences';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  await saveItem({
    originalUrl: 'https://example.com/layout-test',
    title: 'Layout Test Video',
  });
});

describe('Dashboard layout preferences', () => {
  it('defaults to medium cards and four-column maximum grid classes', async () => {
    const { container } = render(<DashboardApp />);
    await screen.findByText('Layout Test Video');
    expect(container.querySelector('ul.grid')?.className).toContain('xl:grid-cols-4');
    expect(container.querySelector('li')?.className).toContain('p-3');
  });

  it('persists small card size and six-column preference across remount and view switches', async () => {
    const view = render(<DashboardApp />);
    await screen.findByText('Layout Test Video');

    fireEvent.click(screen.getByRole('button', { name: 'Layout settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'small' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Maximum cards per row' }), {
      target: { value: '6' },
    });

    await waitFor(async () => {
      const prefs = await queryPreferences();
      expect(prefs.cardSize).toBe('small');
      expect(prefs.maxColumns).toBe(6);
    });

    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(await screen.findByText('Layout Test Video')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));
    expect(view.container.querySelector('ul.grid')?.className).toContain('2xl:grid-cols-6');
    expect(view.container.querySelector('li')?.className).toContain('p-2');

    view.unmount();
    const second = render(<DashboardApp />);
    await screen.findByText('Layout Test Video');
    await waitFor(() => {
      expect(second.container.querySelector('ul.grid')?.className).toContain('2xl:grid-cols-6');
    });
    expect(second.container.querySelector('li')?.className).toContain('p-2');
  });

  it('uses muted destructive styling for the card delete action', async () => {
    render(<DashboardApp />);
    const button = await screen.findByRole('button', { name: 'Delete Layout Test Video' });
    expect(button.className).toContain('bg-destructive-muted-bg');
    expect(button.className).toContain('border-destructive-muted-border');
    expect(button.textContent?.trim()).toBe('');
    // Footer layout: Delete anchored right in the justify-between footer;
    // Edit sits in the left group inside that same footer.
    const editButton = screen.getByRole('button', { name: 'Edit' });
    expect(button.parentElement?.className).toContain('justify-between');
    expect(editButton.parentElement?.parentElement).toBe(button.parentElement);
    expect(editButton.parentElement?.className).toContain('flex-nowrap');
  });
});
