import { useEffect } from 'react';
import { queryPreferences } from '../db/services/preferences';
import type { ThemePreference } from '../types/entities';
import { applyEffectiveTheme, resolveEffectiveTheme, type EffectiveTheme } from '../utils/theme';
import { usePreferences } from './useItems';
import { useMediaQuery } from './useMediaQuery';

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(SYSTEM_DARK_QUERY).matches
  );
}

/**
 * Applies the stored theme before first paint on app startup (main.tsx):
 * reads the shared preferences record once and sets the `.dark` class, so
 * neither popup nor dashboard flashes the wrong theme. Never throws —
 * falls back to the OS scheme if storage is unavailable.
 */
export async function bootstrapTheme(): Promise<void> {
  try {
    const prefs = await queryPreferences();
    applyEffectiveTheme(resolveEffectiveTheme(prefs.theme, systemPrefersDark()));
  } catch {
    applyEffectiveTheme(systemPrefersDark() ? 'dark' : 'light');
  }
}

/**
 * Live theme for a mounted UI surface: follows the shared stored
 * preference (liveQuery — popup and dashboard stay in sync) and OS scheme
 * changes while open. Applies/removes the `.dark` class on <html>.
 */
export function useApplyTheme(): {
  preference: ThemePreference;
  effective: EffectiveTheme;
} {
  const preferences = usePreferences();
  const systemDark = useMediaQuery(SYSTEM_DARK_QUERY);
  const preference: ThemePreference = preferences?.theme ?? 'system';
  const effective = resolveEffectiveTheme(preferences?.theme, systemDark);

  useEffect(() => {
    applyEffectiveTheme(effective);
  }, [effective]);

  return { preference, effective };
}
