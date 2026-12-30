import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManageViewsDialog from './ManageViewsDialog';
import { db } from '../db/database';
import { saveItem } from '../db/services/items';
import { ensureDefaultLibrariesAndViews, listLibraries } from '../db/services/libraries';
import { getSavedView, listSavedViews } from '../db/services/savedViews';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  await ensureDefaultLibrariesAndViews();
});

describe('ManageViewsDialog', () => {
  it('creates, edits, renames, and deletes a custom view without deleting items', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/view-keep',
      title: 'Keep Me',
      contentTypeHint: 'movie',
    });
    const libraries = await listLibraries(db, true);
    const onViewDeleted = vi.fn();

    render(
      <ManageViewsDialog
        open
        onClose={() => undefined}
        libraries={libraries}
        sources={[{ key: 'youtube', name: 'YouTube' }]}
        collections={[]}
        tags={[]}
        currentFilters={{ libraryId: 'library-movie', watchStatus: 'want-to-watch' }}
        currentQuery="sci-fi"
        currentSort="alphabetical"
        initialFromCurrent
        onViewDeleted={onViewDeleted}
      />,
    );

    expect((screen.getByLabelText('View search query') as HTMLInputElement).value).toBe('sci-fi');
    fireEvent.change(screen.getByLabelText('View name'), {
      target: { value: 'Sci-Fi Films' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save view' }));

    expect(await screen.findByText('Sci-Fi Films')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit filters for Sci-Fi Films' }));
    fireEvent.change(screen.getByLabelText('View watch status'), {
      target: { value: 'completed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update view' }));

    await waitFor(async () => {
      const views = await listSavedViews(db, true);
      const custom = views.find((v) => v.name === 'Sci-Fi Films');
      expect(custom?.filters.watchStatus).toBe('completed');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Rename Sci-Fi Films' }));
    fireEvent.change(screen.getByLabelText('Rename view'), {
      target: { value: 'Watched Sci-Fi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Watched Sci-Fi')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Watched Sci-Fi' }));
    const confirm = screen.getByRole('alertdialog', {
      name: 'Confirm delete Watched Sci-Fi',
    });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete view' }));

    await waitFor(async () => {
      const views = await listSavedViews(db, true);
      expect(views.some((v) => v.name === 'Watched Sci-Fi')).toBe(false);
    });
    expect(onViewDeleted).toHaveBeenCalledTimes(1);
    expect(await db.items.get(saved.itemId)).toBeDefined();
  });

  it('hides and restores system views without offering delete', async () => {
    const libraries = await listLibraries(db, true);
    render(
      <ManageViewsDialog
        open
        onClose={() => undefined}
        libraries={libraries}
        sources={[]}
        collections={[]}
        tags={[]}
        currentFilters={{}}
        currentQuery=""
        currentSort="recently-added"
      />,
    );

    expect(await screen.findByRole('button', { name: 'Hide Watching' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete Watching' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Hide Watching' }));
    await waitFor(async () => {
      expect((await getSavedView('view-watching', db))?.visible).toBe(false);
    });
    expect(await screen.findByRole('button', { name: 'Restore Watching' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Restore Watching' }));
    await waitFor(async () => {
      expect((await getSavedView('view-watching', db))?.visible).toBe(true);
    });
  });
});
