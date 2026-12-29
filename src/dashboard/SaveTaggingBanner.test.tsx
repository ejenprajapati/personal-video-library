import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SaveTaggingBanner from './SaveTaggingBanner';
import { db } from '../db/database';
import { getItem, saveItem } from '../db/services/items';
import { tagsForItem } from '../db/services/tags';

async function seedItem() {
  return saveItem({
    originalUrl: 'https://www.youtube.com/watch?v=abc123_-X',
    title: 'Complete Python Django REST API Tutorial',
    fromPage: true,
  });
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('SaveTaggingBanner (keyboard-shortcut tagging page)', () => {
  it('pre-selects suggestions, applies only selected ones with suggested origin', async () => {
    const saved = await seedItem();
    const onClose = vi.fn();
    render(<SaveTaggingBanner itemId={saved.itemId} onClose={onClose} />);

    const pythonChip = await screen.findByRole('button', { name: /Python/ });
    expect(pythonChip).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Tutorial' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add selected tags' }));

    expect(await screen.findByText(/Added tags:/)).toBeTruthy();
    const tags = await tagsForItem(saved.itemId);
    expect(tags.map((t) => t.name).sort()).toEqual([
      'Django',
      'Programming',
      'Python',
      'REST API',
    ]);
    const joins = await db.itemTags.toArray();
    expect(joins.every((join) => join.origin === 'suggested')).toBe(true);
  });

  it('Skip assigns nothing and the saved item remains', async () => {
    const saved = await seedItem();
    const onClose = vi.fn();
    const { unmount } = render(
      <SaveTaggingBanner itemId={saved.itemId} onClose={onClose} />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(await getItem(saved.itemId)).toBeDefined();
    expect(await tagsForItem(saved.itemId)).toHaveLength(0);
  });

  it('closing via the X button preserves the saved item untouched', async () => {
    const saved = await seedItem();
    const onClose = vi.fn();
    const { unmount } = render(
      <SaveTaggingBanner itemId={saved.itemId} onClose={onClose} />,
    );
    await screen.findByRole('button', { name: /Python/ });
    fireEvent.click(screen.getByRole('button', { name: 'Close tagging' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(await getItem(saved.itemId)).toBeDefined();
    expect(await tagsForItem(saved.itemId)).toHaveLength(0);
  });
});
