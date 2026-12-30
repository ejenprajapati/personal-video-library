import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import ManageLibrariesDialog from './ManageLibrariesDialog';
import { db } from '../db/database';
import { assignItemToLibrary, getItem, saveItem } from '../db/services/items';
import {
  createCustomLibrary,
  ensureDefaultLibrariesAndViews,
  getLibrary,
  listLibraries,
} from '../db/services/libraries';
import { UNCATEGORIZED_LIBRARY_ID } from '../db/defaultLibraries';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  await ensureDefaultLibrariesAndViews();
});

describe('ManageLibrariesDialog', () => {
  it('creates a custom library without automatically moving existing items', async () => {
    const existing = await saveItem({
      originalUrl: 'https://example.com/vid-1',
      title: 'Existing Video',
      contentTypeHint: 'video',
    });
    render(<ManageLibrariesDialog open onClose={() => undefined} />);

    fireEvent.change(await screen.findByLabelText('New library name'), {
      target: { value: 'Programming Tutorials' },
    });
    fireEvent.change(screen.getByLabelText('Base classification'), {
      target: { value: 'video' },
    });
    fireEvent.change(screen.getByLabelText('Library description'), {
      target: { value: 'Coding deep dives' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create library' }));

    expect(await screen.findByText('Programming Tutorials')).toBeTruthy();
    expect(screen.getByText(/Coding deep dives/)).toBeTruthy();
    expect((await getItem(existing.itemId))?.libraryId).toBe('library-video');
  });

  it('renames, hides, and restores a built-in library while protecting Uncategorized', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/movie-1',
      title: 'Sample Movie',
      contentTypeHint: 'movie',
    });
    render(<ManageLibrariesDialog open onClose={() => undefined} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Movies' }));
    const renameInput = screen.getByLabelText('Edit library name');
    fireEvent.change(renameInput, { target: { value: 'Films' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Films')).toBeTruthy();
    expect((await getItem(saved.itemId))?.libraryId).toBe('library-movie');
    expect((await getLibrary('library-movie'))?.name).toBe('Films');

    fireEvent.click(screen.getByRole('button', { name: 'Hide Films' }));
    expect(await screen.findByRole('button', { name: 'Restore Films' })).toBeTruthy();
    expect((await getItem(saved.itemId))?.libraryId).toBe('library-movie');

    fireEvent.click(screen.getByRole('button', { name: 'Restore Films' }));
    expect(await screen.findByRole('button', { name: 'Hide Films' })).toBeTruthy();

    // Uncategorized is listed in management but has no Hide or Delete actions.
    expect(screen.getByText('Uncategorized')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hide Uncategorized' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Uncategorized' })).toBeNull();
  });

  it('requires explicit destination and shows item count when deleting a custom library', async () => {
    const custom = await createCustomLibrary(
      { name: 'Watchlist Extras', builtinType: 'video' },
      db,
    );
    const saved = await saveItem({
      originalUrl: 'https://example.com/extra-1',
      title: 'Extra Video',
    });
    await assignItemToLibrary(saved.itemId, custom.id);

    render(<ManageLibrariesDialog open onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Watchlist Extras' }));

    const confirm = screen.getByRole('alertdialog', {
      name: 'Confirm delete Watchlist Extras',
    });
    expect(within(confirm).getByText(/1 item will be moved/)).toBeTruthy();
    fireEvent.change(within(confirm).getByLabelText('Destination library'), {
      target: { value: UNCATEGORIZED_LIBRARY_ID },
    });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete library' }));

    await waitFor(async () => {
      expect(await getLibrary(custom.id)).toBeUndefined();
      expect((await getItem(saved.itemId))?.libraryId).toBe(UNCATEGORIZED_LIBRARY_ID);
    });
  });

  it('reorders libraries when moving an item up', async () => {
    render(<ManageLibrariesDialog open onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Move Movies up' }));
    await waitFor(async () => {
      const ordered = await listLibraries(db, true);
      expect(ordered[0]?.id).toBe('library-movie');
    });
  });
});
