import type { ThemePreference } from '../types/entities';

export type EffectiveTheme = 'light' | 'dark';

/** Resolve a stored preference (absent = system) against the OS scheme. */
export function resolveEffectiveTheme(
  preference: ThemePreference | undefined,
  systemPrefersDark: boolean,
): EffectiveTheme {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

/** Toggle the `.dark` class that drives every semantic token in index.css. */
export function applyEffectiveTheme(effective: EffectiveTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', effective === 'dark');
}
