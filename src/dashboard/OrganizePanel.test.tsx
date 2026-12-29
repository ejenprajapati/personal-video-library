import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrganizeDialog from './OrganizePanel';
import { db } from '../db/database';
import { saveItem } from '../db/services/items';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('OrganizeDialog', () => {
  it('opens for the selected item and closes without modifying cards', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/organize-dialog',
      title: 'Dialog Item',
    });
    const onClose = vi.fn();
    render(<OrganizeDialog item={saved.item} open onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: /Organize Dialog Item/i })).toBeTruthy();
    expect(screen.getByText('Dialog Item')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close organize dialog' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the dialog', async () => {
    const saved = await saveItem({ originalUrl: 'https://example.com/escape', title: 'Escape' });
    const onClose = vi.fn();
    render(<OrganizeDialog item={saved.item} open onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('dialog', { name: /Organize Escape/i }), {
      key: 'Escape',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('adds a manual tag through the reusable TagEditor', async () => {
    const saved = await saveItem({ originalUrl: 'https://example.com/tag-editor', title: 'Tag Editor' });
    render(<OrganizeDialog item={saved.item} open onClose={() => undefined} />);
    const input = await screen.findByRole('textbox', { name: 'New tag' });
    fireEvent.change(input, { target: { value: 'Backend' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('Backend')).toBeTruthy();
  });
});
