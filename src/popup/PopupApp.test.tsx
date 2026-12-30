import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PopupApp from './PopupApp';
import { db } from '../db/database';
import { getItem, listAllItems, saveItem } from '../db/services/items';
import { tagsForItem } from '../db/services/tags';
import { updatePreferences } from '../db/services/preferences';

/**
 * Save-time smart-tag selection (Phase 2.1): the item is persisted by the
 * (mocked) worker save BEFORE suggestions render; tagging is opt-in via
 * "Add selected tags", and Skip/close can never lose the save.
 */
function installChromeMock(
  saveTitle: string,
  options?: { classificationConfidence?: 'low'; forceDuplicate?: boolean },
) {
  const sendMessage = vi.fn(
    async (request: { type: string; requestId: string }) => {
      const saved = await saveItem({
        originalUrl: 'https://example.com/watch',
        title: saveTitle,
        fromPage: true,
        classificationConfidence: options?.classificationConfidence,
      });
      return {
        status: options?.forceDuplicate ? 'duplicate' : 'saved',
        requestId: request.requestId,
        itemId: saved.item.id,
      };
    },
  );
  vi.stubGlobal('chrome', {
    tabs: {
      query: vi.fn(async () => [
        { id: 1, title: 'Tab Title', url: 'https://example.com/watch' },
      ]),
      create: vi.fn(async () => undefined),
    },
    runtime: {
      sendMessage,
      getURL: (path: string) => `chrome-extension://test/${path}`,
    },
  });
  return sendMessage;
}

async function saveFromPopup() {
  const button = await screen.findByRole('button', { name: /save to library/i });
  await waitFor(() => {
    expect(button).not.toBeDisabled();
  });
  fireEvent.click(button);
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('dark');
});

describe('PopupApp save-time tag selection', () => {
  it('shows pre-selected suggestions after save; Add applies only selected tags', async () => {
    installChromeMock('Complete Python Django REST API Tutorial');
    render(<PopupApp />);
    await saveFromPopup();

    expect(await screen.findByText('Suggested tags')).toBeTruthy();
    // Item is already persisted before any tagging decision.
    expect(await listAllItems()).toHaveLength(1);

    // All suggestions start selected; deselect Tutorial.
    const tutorialChip = screen.getByRole('button', { name: 'Tutorial' });
    expect(tutorialChip).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tutorialChip);
    expect(tutorialChip).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Add selected tags' }));
    expect(await screen.findByText(/Added tags:/)).toBeTruthy();

    const [item] = await listAllItems();
    const tags = await tagsForItem(item!.id);
    expect(tags.map((t) => t.name).sort()).toEqual([
      'Django',
      'Programming',
      'Python',
      'REST API',
    ]);
    const joins = await db.itemTags.toArray();
    expect(joins.every((join) => join.origin === 'suggested')).toBe(true);
  });

  it('Skip keeps the saved item and applies no tags', async () => {
    installChromeMock('Complete Python Django REST API Tutorial');
    render(<PopupApp />);
    await saveFromPopup();
    expect(await screen.findByText('Suggested tags')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.queryByText('Suggested tags')).toBeNull();
    });
    const items = await listAllItems();
    expect(items).toHaveLength(1);
    expect(await tagsForItem(items[0]!.id)).toHaveLength(0);
  });

  it('applies the shared stored dark theme preference', async () => {
    await updatePreferences({ theme: 'dark' });
    installChromeMock('Complete Python Django REST API Tutorial');
    render(<PopupApp />);
    await screen.findByRole('button', { name: /save to library/i });
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
  });

  it('untouched Confirm in the low-confidence chooser records an explicit user choice', async () => {
    installChromeMock('Complete Python Django REST API Tutorial', {
      classificationConfidence: 'low',
    });
    render(<PopupApp />);
    await saveFromPopup();
    expect(
      await screen.findByText('What type of content are you saving?'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(async () => {
      const [item] = await listAllItems();
      expect((await getItem(item!.id))?.classificationSource).toBe('user');
    });
  });

  it('duplicate save shows already-saved state without suggestions or classification prompts', async () => {
    installChromeMock('Complete Python Django REST API Tutorial', {
      classificationConfidence: 'low',
      forceDuplicate: true,
    });
    render(<PopupApp />);
    await saveFromPopup();
    expect(await screen.findByText('Already in your library.')).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByText('Suggested tags')).toBeNull();
    expect(screen.queryByText('What type of content are you saving?')).toBeNull();
    expect(await listAllItems()).toHaveLength(1);
  });

  it('shows no tagging interface when there are no suggestions', async () => {
    installChromeMock('x');
    render(<PopupApp />);
    await saveFromPopup();
    expect(await screen.findByText(/Saved\./)).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByText('Suggested tags')).toBeNull();
    expect(await listAllItems()).toHaveLength(1);
  });
});
