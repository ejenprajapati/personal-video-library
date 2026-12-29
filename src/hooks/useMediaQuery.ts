import { useCallback, useSyncExternalStore } from 'react';

/**
 * Reactive CSS media-query hook for responsive dashboard navigation
 * (Phase 2.1.1 Task B). Falls back to `false` where matchMedia is
 * unavailable (older jsdom), letting tests mock it explicitly.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => undefined;
      }
      const media = window.matchMedia(query);
      if (typeof media.addEventListener === 'function') {
        media.addEventListener('change', onStoreChange);
        return () => media.removeEventListener('change', onStoreChange);
      }
      media.addListener(onStoreChange);
      return () => media.removeListener(onStoreChange);
    },
    [query],
  );

  const getSnapshot = useCallback(
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(query).matches
        : false,
    [query],
  );

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Breakpoint policy (Phase 2.1.1 Task B §D):
 *  - ≥1280px: expanded sidebar by default, manually collapsible.
 *  - 1024–1279px: compact icon rail by default (explicit preference wins).
 *  - <1024px: no permanent sidebar; hamburger + slide-in drawer. */
export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';
export const COMPACT_BAND_MEDIA_QUERY = '(max-width: 1279.95px)';
