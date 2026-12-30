import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import EditSavedItemDialog from './EditSavedItemDialog';
import { db } from '../db/database';
import { getItem, saveItem } from '../db/services/items';
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  await ensureDefaultLibrariesAndViews();
});

describe('EditSavedItemDialog', () => {
  it('persists title, notes, library and watch status', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/edit-test',
      title: 'Before',
      notes: 'old note',
    });
    render(<EditSavedItemDialog item={saved.item} open onClose={() => undefined} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
      target: { value: 'After' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Personal notes' }), {
      target: { value: 'where I stopped' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Library' }), {
      target: { value: 'library-movie' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Watch status' }), {
      target: { value: 'completed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(async () => {
      const item = await getItem(saved.itemId);
      expect(item?.title).toBe('After');
      expect(item?.notes).toBe('where I stopped');
      expect(item?.contentType).toBe('movie');
      expect(item?.libraryId).toBe('library-movie');
      expect(item?.watchStatus).toBe('completed');
    });
  });

  it('allows moving to Bookmarks library and exposes it as a library', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/page',
      title: 'Page',
      contentTypeHint: 'video',
    });
    render(<EditSavedItemDialog item={saved.item} open onClose={() => undefined} />);
    const select = screen.getByRole('combobox', { name: 'Library' });
    expect(select.querySelector('option[value="library-bookmark"]')).toBeTruthy();
    fireEvent.change(select, { target: { value: 'library-bookmark' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(async () => {
      const item = await getItem(saved.itemId);
      expect(item?.contentType).toBe('bookmark');
      expect(item?.libraryId).toBe('library-bookmark');
    });
  });

  it('rejects negative duration without writing', async () => {
    const saved = await saveItem({ originalUrl: 'https://example.com/duration', title: 'Duration' });
    render(<EditSavedItemDialog item={saved.item} open onClose={() => undefined} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Duration (seconds)' }), {
      target: { value: '-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('whole number');
  });
});
