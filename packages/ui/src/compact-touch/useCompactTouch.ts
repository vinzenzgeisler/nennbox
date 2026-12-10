import { useSyncExternalStore } from 'react';

/**
 * Phone layout: up to 600 px wide, or a touch device (coarse pointer) up to the
 * 860 px bottom-bar breakpoint. Desktop widths and mouse pointers never match.
 */
export const COMPACT_TOUCH_QUERY =
  '(max-width: 600px), (pointer: coarse) and (max-width: 860px)';

export function useCompactTouch(): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const query = window.matchMedia(COMPACT_TOUCH_QUERY);
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia(COMPACT_TOUCH_QUERY).matches,
    () => false,
  );
}
