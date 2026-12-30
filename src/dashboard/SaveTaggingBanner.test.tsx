import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('duplicate mode shows already-saved notice without suggestions or classification prompts', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/duplicate-banner',
      title: 'Python Django Tutorial',
      classificationConfidence: 'low',
    });
    const onClose = vi.fn();
    render(<SaveTaggingBanner itemId={saved.itemId} duplicate onClose={onClose} />);
    expect(await screen.findByText('Already in your library.')).toBeTruthy();
    expect(screen.queryByText('Suggested tags')).toBeNull();
    expect(screen.queryByText('What are you saving?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add selected tags' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open existing item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close tagging' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(await getItem(saved.itemId)).toBeDefined();
  });

  it('untouched Confirm applies the displayed suggested type as an explicit user choice', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/low-movie',
      title: 'Low Confidence Movie',
      contentTypeHint: 'movie',
      classificationConfidence: 'low',
      classificationSource: 'auto',
    });
    render(<SaveTaggingBanner itemId={saved.itemId} onClose={() => undefined} />);
    const select = await screen.findByRole('combobox', { name: 'Content type' });
    expect(select).toHaveValue('movie');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      const item = await getItem(saved.itemId);
      expect(item?.contentType).toBe('movie');
      expect(item?.classificationSource).toBe('user');
      expect(item?.classificationConfidence).toBe('high');
    });
  });

  it('changed selection wins over the suggestion', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/low-anime',
      title: 'Low Confidence Anime',
      contentTypeHint: 'bookmark',
      classificationConfidence: 'low',
      classificationSource: 'auto',
    });
    render(<SaveTaggingBanner itemId={saved.itemId} onClose={() => undefined} />);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Content type' }), {
      target: { value: 'anime' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      expect((await getItem(saved.itemId))?.contentType).toBe('anime');
    });
  });

  it('cancelling series detachment preserves type and relationship', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/low-series',
      title: 'Series Episode',
      contentTypeHint: 'bookmark',
      classificationConfidence: 'low',
      classificationSource: 'auto',
    });
    await db.series.add({
      id: 'series-banner-1',
      title: 'Banner Series',
      contentType: 'tv-series',
      createdAt: 1,
      updatedAt: 1,
    });
    await db.items.update(saved.itemId, {
      seriesId: 'series-banner-1',
      seasonNumber: 1,
      episodeNumber: 1,
    });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<SaveTaggingBanner itemId={saved.itemId} onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/Type not changed/)).toBeTruthy();
    const item = await getItem(saved.itemId);
    expect(item?.seriesId).toBe('series-banner-1');
    expect(item?.classificationSource).toBe('auto');
    confirmSpy.mockRestore();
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
