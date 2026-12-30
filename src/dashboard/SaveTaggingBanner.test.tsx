import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SaveTaggingBanner from './SaveTaggingBanner';
import { db } from '../db/database';
import { getItem, saveItem } from '../db/services/items';
import { createCustomLibrary, ensureDefaultLibrariesAndViews } from '../db/services/libraries';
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
  await ensureDefaultLibrariesAndViews();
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
    expect(screen.queryByText('Choose a library for this item')).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Primary library' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add selected tags' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open existing item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close tagging' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(await getItem(saved.itemId)).toBeDefined();
  });

  it('untouched Confirm applies the displayed suggested library as an explicit user choice', async () => {
    const saved = await saveItem({
      originalUrl: 'https://example.com/low-movie',
      title: 'Low Confidence Movie',
      contentTypeHint: 'movie',
      classificationConfidence: 'low',
      classificationSource: 'auto',
    });
    render(<SaveTaggingBanner itemId={saved.itemId} onClose={() => undefined} />);
    const select = await screen.findByRole('combobox', { name: 'Primary library' });
    await waitFor(() => {
      expect(select).toHaveValue('library-movie');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      const item = await getItem(saved.itemId);
      expect(item?.libraryId).toBe('library-movie');
      expect(item?.contentType).toBe('movie');
      expect(item?.classificationSource).toBe('user');
      expect(item?.classificationConfidence).toBe('high');
    });
  });

  it('changed selection wins over the suggestion including custom libraries', async () => {
    const custom = await createCustomLibrary({ name: 'Anime Vault', builtinType: 'anime' });
    const saved = await saveItem({
      originalUrl: 'https://example.com/low-anime',
      title: 'Low Confidence Anime',
      contentTypeHint: 'bookmark',
      classificationConfidence: 'low',
      classificationSource: 'auto',
    });
    render(<SaveTaggingBanner itemId={saved.itemId} onClose={() => undefined} />);
    const select = await screen.findByRole('combobox', { name: 'Primary library' });
    await waitFor(() => {
      expect(select.querySelector(`option[value="${custom.id}"]`)).toBeTruthy();
    });
    fireEvent.change(select, { target: { value: custom.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      const item = await getItem(saved.itemId);
      expect(item?.libraryId).toBe(custom.id);
      expect(item?.contentType).toBe('anime');
      expect(item?.classificationSource).toBe('user');
    });
  });

  it('cancelling series detachment preserves library, type, and relationship', async () => {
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
    expect(await screen.findByText(/Library not changed/)).toBeTruthy();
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
