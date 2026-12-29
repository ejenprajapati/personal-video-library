import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardApp from './DashboardApp';
import { bootstrapTheme } from '../hooks/useTheme';
import { db } from '../db/database';
import { updatePreferences, queryPreferences } from '../db/services/preferences';

let systemDark = false;
const changeListeners: Array<() => void> = [];

function installMatchMedia() {
  const matchMedia = vi.fn((query: string) => {
    const matches = query.includes('prefers-color-scheme')
      ? systemDark
      : query.includes('min-width: 1024')
        ? true
        : query.includes('max-width: 1279')
          ? false
          : false;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn((_event: string, cb: () => void) => {
        changeListeners.push(cb);
      }),
      removeEventListener: vi.fn((_event: string, cb: () => void) => {
        const index = changeListeners.indexOf(cb);
        if (index >= 0) changeListeners.splice(index, 1);
      }),
      addListener: vi.fn((cb: () => void) => changeListeners.push(cb)),
      removeListener: vi.fn((cb: () => void) => {
        const index = changeListeners.indexOf(cb);
        if (index >= 0) changeListeners.splice(index, 1);
      }),
      dispatchEvent: vi.fn(() => true),
    };
  });
  vi.stubGlobal('matchMedia', matchMedia);
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: matchMedia,
  });
}

function setSystemDark(value: boolean) {
  systemDark = value;
  for (const listener of [...changeListeners]) listener();
}

beforeEach(async () => {
  systemDark = false;
  changeListeners.length = 0;
  installMatchMedia();
  document.documentElement.classList.remove('dark');
  await Promise.all(db.tables.map((t) => t.clear()));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('dark');
});

describe('DashboardApp theme application', () => {
  it('stored Light wins over a dark OS scheme', async () => {
    systemDark = true;
    await updatePreferences({ theme: 'light' });
    render(<DashboardApp />);
    await screen.findByRole('combobox', { name: 'Appearance' });
    // Preferences load async via liveQuery; wait for Light to be applied.
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });
  });

  it('selector Dark applies immediately and persists', async () => {
    render(<DashboardApp />);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Appearance' }), {
      target: { value: 'dark' },
    });
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
    await waitFor(async () => {
      expect((await queryPreferences()).theme).toBe('dark');
    });
  });

  it('System follows live OS theme changes', async () => {
    await updatePreferences({ theme: 'system' });
    render(<DashboardApp />);
    await screen.findByRole('combobox', { name: 'Appearance' });
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await act(async () => {
      setSystemDark(true);
    });
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
  });

  it('bootstrapTheme applies the stored preference before render', async () => {
    await updatePreferences({ theme: 'dark' });
    document.documentElement.classList.remove('dark');
    await bootstrapTheme();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
