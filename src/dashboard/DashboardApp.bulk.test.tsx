import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import DashboardApp from './DashboardApp';
import { db } from '../db/database';
import { listAllItems, saveItem } from '../db/services/items';
import {
  createCollection,
  listCollections,
  setItemCollection,
} from '../db/services/collections';
import { assignTagByName } from '../db/services/tags';

async function seed() {
  await Promise.all(db.tables.map((t) => t.clear()));
}

describe('DashboardApp bulk selection/deletion (Phase 2.1)', () => {
  beforeEach(seed);

  it('select-all is scoped to the current source; cancel is safe; collections survive', async () => {
    const yt1 = await saveItem({
      originalUrl: 'https://www.youtube.com/watch?v=bulk111',
      title: 'Bulk One',
      fromPage: true,
    });
    const yt2 = await saveItem({
      originalUrl: 'https://www.youtube.com/shorts/bulk222',
      title: 'Bulk Two',
      fromPage: true,
    });
    await saveItem({
      originalUrl: 'https://vimeo.com/999',
      title: 'Bulk Other',
      fromPage: true,
    });
    const collection = await createCollection('BulkColl');
    await setItemCollection(yt1.itemId, collection.id, true);
    await setItemCollection(yt2.itemId, collection.id, true);
    await assignTagByName(yt1.itemId, 'BulkTag', 'manual');

    render(<DashboardApp />);
    fireEvent.click(await screen.findByRole('button', { name: /youtube/i }));
    expect(await screen.findByText('Bulk One')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    const checkbox = screen.getByLabelText('Select Bulk One');
    fireEvent.click(checkbox);
    expect(screen.getByText('1 selected')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('2 selected')).toBeTruthy();

    // Cancel in the confirmation dialog leaves everything untouched.
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Bulk One')).toBeTruthy();

    // Confirming deletes only the selected (YouTube) items.
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete permanently',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Bulk One')).toBeNull();
    });

    expect((await listAllItems()).map((i) => i.title)).toEqual(['Bulk Other']);
    expect((await listCollections()).map((c) => c.name)).toEqual(['BulkColl']);
    expect(await db.itemTags.where('itemId').equals(yt1.itemId).count()).toBe(0);
    expect(await db.itemCollections.where('itemId').equals(yt2.itemId).count()).toBe(0);
  });

  it('select-all in a collection deletes only that collection’s items', async () => {
    const a = await saveItem({ originalUrl: 'https://example.com/a1', title: 'Coll A' });
    const b = await saveItem({ originalUrl: 'https://example.com/b1', title: 'Coll B' });
    await saveItem({ originalUrl: 'https://example.com/c1', title: 'Outside' });
    const collection = await createCollection('KeepColl');
    await setItemCollection(a.itemId, collection.id, true);
    await setItemCollection(b.itemId, collection.id, true);

    render(<DashboardApp />);
    fireEvent.click(await screen.findByRole('button', { name: /^KeepColl/ }));
    expect(await screen.findByText('Coll A')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete permanently',
      }),
    );

    await waitFor(() => {
      expect(screen.queryByText('Coll A')).toBeNull();
    });
    expect((await listAllItems()).map((i) => i.title)).toEqual(['Outside']);
    // The collection survives, now empty.
    expect((await listCollections()).map((c) => c.name)).toEqual(['KeepColl']);
    expect(await db.itemCollections.count()).toBe(0);
  });
});
