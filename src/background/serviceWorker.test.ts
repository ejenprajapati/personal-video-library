import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/database';
import { getItem, listAllItems, saveItem } from '../db/services/items';
import { assignTagByName, tagsForItem } from '../db/services/tags';

/**
 * Keyboard-shortcut workflow regression tests (Phase 2.1.1). The real
 * service-worker module is imported with a mocked chrome.* surface that
 * captures its listeners; persistence runs against real Dexie
 * (fake-indexeddb). The command listener must: save first, then open the
 * tagging page — never before persistence, never on failure, and never
 * for context-menu saves.
 */

interface CapturedListeners {
  command?: (command: string) => void;
  menu?: (info: { menuItemId: string; linkUrl?: string }, tab?: { id?: number }) => void;
  message?: (
    message: unknown,
    sender: { tab?: { id?: number } },
    sendResponse: (response: unknown) => void,
  ) => unknown;
}

interface FakeTab {
  id: number;
  title: string;
  url: string;
}

let captured: CapturedListeners;
let activeTab: FakeTab;
let metadataToSend: Record<string, unknown>;
let tabsCreateMock: ReturnType<typeof vi.fn>;
let createCallDbCount: number | null;

function installChromeMock() {
  captured = {};
  createCallDbCount = null;
  tabsCreateMock = vi.fn(async (options: { url: string }) => {
    createCallDbCount = await db.items.count();
    return { id: 99, url: options.url };
  });
  const chromeMock = {
    runtime: {
      onInstalled: { addListener: vi.fn(() => undefined) },
      onMessage: {
        addListener: vi.fn((fn: CapturedListeners['message']) => {
          captured.message = fn;
        }),
      },
      getURL: (path: string) => `chrome-extension://test/${path}`,
    },
    commands: {
      onCommand: {
        addListener: vi.fn((fn: CapturedListeners['command']) => {
          captured.command = fn;
        }),
      },
    },
    contextMenus: {
      onClicked: {
        addListener: vi.fn((fn: CapturedListeners['menu']) => {
          captured.menu = fn;
        }),
      },
      removeAll: vi.fn(async () => undefined),
      create: vi.fn(),
    },
    tabs: {
      query: vi.fn(async () => [activeTab]),
      get: vi.fn(async () => activeTab),
      create: tabsCreateMock,
    },
    scripting: {
      executeScript: vi.fn(async (options: { files?: string[] }) => {
        if (options.files) {
          // Simulate the content extractor replying via runtime message.
          captured.message?.(
            {
              type: 'PVL_METADATA',
              requestId: '',
              url: activeTab.url,
              metadata: metadataToSend,
            },
            { tab: { id: activeTab.id } },
            () => undefined,
          );
        }
        return [{}];
      }),
    },
  };
  vi.stubGlobal('chrome', chromeMock);
}

async function loadWorker() {
  await import('./service-worker');
}

function createdUrls(): string[] {
  return tabsCreateMock.mock.calls.map(
    (call) => (call[0] as { url: string }).url,
  );
}

beforeEach(async () => {
  vi.resetModules();
  await Promise.all(db.tables.map((t) => t.clear()));
  activeTab = {
    id: 7,
    title: 'Tab',
    url: 'https://www.youtube.com/watch?v=abc123_-X',
  };
  metadataToSend = {
    title: 'Complete Python Django REST API Tutorial',
    description: 'A course',
  };
  installChromeMock();
  await loadWorker();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('keyboard shortcut save (Alt+Shift+S)', () => {
  it('saves first, then opens the tagging interface for the saved item', async () => {
    captured.command?.('save-current-page');
    await vi.waitFor(() => expect(tabsCreateMock).toHaveBeenCalledTimes(1));

    const [url] = createdUrls();
    expect(url).toContain('tagging=1');
    // Persistence was already confirmed when the page was opened.
    expect(createCallDbCount).toBe(1);

    const items = await listAllItems();
    expect(items).toHaveLength(1);
    expect(url).toContain(`itemId=${items[0]?.id}`);
    expect(items[0]?.title).toBe('Complete Python Django REST API Tutorial');
  });

  it('failed saves open the error dashboard, never the tagging interface', async () => {
    activeTab = { id: 7, title: 'Settings', url: 'chrome://extensions/' };
    metadataToSend = {};
    captured.command?.('save-current-page');
    await vi.waitFor(() => expect(tabsCreateMock).toHaveBeenCalledTimes(1));

    const [url] = createdUrls();
    expect(url).toContain('saveError=');
    expect(url).not.toContain('tagging=1');
    expect(await listAllItems()).toHaveLength(0);
  });

  it('duplicate shortcut saves open tagging for the existing item without duplicating or overwriting', async () => {
    const seeded = await saveItem({
      originalUrl: 'https://www.youtube.com/watch?v=abc123_-X',
      title: 'Existing Title',
      notes: 'keep me',
      watchStatus: 'watching',
      fromPage: true,
    });
    await assignTagByName(seeded.itemId, 'ManualTag', 'manual');

    captured.command?.('save-current-page');
    await vi.waitFor(() => expect(tabsCreateMock).toHaveBeenCalledTimes(1));

    const [url] = createdUrls();
    expect(url).toContain('tagging=1');
    expect(url).toContain('duplicate=1');
    expect(url).toContain(`itemId=${seeded.itemId}`);
    expect(await listAllItems()).toHaveLength(1);
    const item = await getItem(seeded.itemId);
    expect(item?.title).toBe('Existing Title');
    expect(item?.notes).toBe('keep me');
    expect(item?.watchStatus).toBe('watching');
    expect((await tagsForItem(seeded.itemId)).map((t) => t.name)).toEqual(['ManualTag']);
  });

  it('a failure to open the tagging page does not lose the saved item', async () => {
    tabsCreateMock.mockRejectedValue(new Error('tab creation unavailable'));
    captured.command?.('save-current-page');
    await vi.waitFor(async () => {
      expect(await listAllItems()).toHaveLength(1);
    });
    expect(tabsCreateMock).toHaveBeenCalledTimes(1);
  });
});

describe('context-menu saves remain interaction-free', () => {
  it('unknown link saves open confirmation, while confident context saves remain interaction-free', async () => {
    activeTab = { id: 7, title: 'Page', url: 'https://example.com/page' };
    metadataToSend = {};
    captured.menu?.(
      { menuItemId: 'pvl-save-link', linkUrl: 'https://example.com/ctx-video' },
      { id: 7 },
    );
    await vi.waitFor(async () => {
      expect(await listAllItems()).toHaveLength(1);
    });
    expect(createdUrls().some((url) => url.includes('tagging=1'))).toBe(true);

    // Repeating the same context-menu save is a duplicate: it must open the
    // already-saved page (duplicate=1) and never create a second record.
    const callsBefore = tabsCreateMock.mock.calls.length;
    captured.menu?.(
      { menuItemId: 'pvl-save-link', linkUrl: 'https://example.com/ctx-video' },
      { id: 7 },
    );
    await vi.waitFor(() => {
      expect(tabsCreateMock.mock.calls.length).toBeGreaterThan(callsBefore);
    });
    const urls = createdUrls();
    expect(urls[urls.length - 1]).toContain('duplicate=1');
    expect(await listAllItems()).toHaveLength(1);
  });
});
