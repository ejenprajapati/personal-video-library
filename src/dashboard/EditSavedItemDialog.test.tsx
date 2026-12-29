import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import EditSavedItemDialog from './EditSavedItemDialog';
import { db } from '../db/database';
import { getItem, saveItem } from '../db/services/items';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('EditSavedItemDialog', () => {
  it('persists title, notes, content type and watch status', async () => {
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
    fireEvent.change(screen.getByRole('combobox', { name: 'Content type' }), {
      target: { value: 'movie' },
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
      expect(item?.watchStatus).toBe('completed');
    });
  });

  it('allows reclassification to bookmark and exposes bookmark as a content type', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/page',
      title: 'Page',
      contentTypeHint: 'video',
    });
    render(<EditSavedItemDialog item={saved.item} open onClose={() => undefined} />);
    const select = screen.getByRole('combobox', { name: 'Content type' });
    expect(select.querySelector('option[value="bookmark"]')).toBeTruthy();
    fireEvent.change(select, { target: { value: 'bookmark' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(async () => {
      const item = await getItem(saved.itemId);
      expect(item?.contentType).toBe('bookmark');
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
