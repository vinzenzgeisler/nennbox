import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useMobileSearch } from '../shell/MobileShellContext.js';
import {
  entrySearchBackSettled,
  popEntrySearch,
  preserveEntrySearch,
  trackEntrySearch,
} from './entrySearchHistory.js';

/** Inline search never consumes the outside control's original first-tap action. */
export function useMobileEntrySearch(onFinish?: () => void) {
  const [searching, setSearching] = useState(false);
  const finishRef = useRef(onFinish);
  const href = useRef(location.href);
  const id = useId();
  useEffect(() => {
    finishRef.current = onFinish;
    href.current = location.href;
  });
  const finish = useCallback(() => {
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement.closest('.nb-number-search')
    )
      document.activeElement.blur();
    setSearching(false);
    finishRef.current?.();
  }, []);
  useMobileSearch(
    useCallback(() => {
      if (searching) finish();
      else {
        const pending = entrySearchBackSettled();
        if (pending) void pending.then(() => setSearching(true));
        else setSearching(true);
      }
    }, [searching, finish]),
  );
  useEffect(() => {
    if (!searching) return;
    history.pushState({ ...history.state, nbEntrySearch: id }, '');
    const stopTracking = trackEntrySearch(location.href);
    let popped = false;
    const pop = (event: PopStateEvent) => {
      popped = true;
      preserveEntrySearch(event, href.current);
      finish();
    };
    const outsideTarget = (target: EventTarget | null) =>
      target instanceof Element &&
      !target.closest('.nb-number-search, .nb-float-search');
    const outside = (event: MouseEvent) => {
      if (outsideTarget(event.target)) finish();
    };
    let origin: { x: number; y: number; id: number } | null = null;
    const down = (event: PointerEvent) => {
      origin =
        outsideTarget(event.target) && event.isPrimary !== false
          ? { x: event.clientX, y: event.clientY, id: event.pointerId }
          : null;
    };
    const move = (event: PointerEvent) => {
      if (
        origin?.id === event.pointerId &&
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10
      ) {
        origin = null;
        finish();
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
    };
    document.addEventListener('click', outside, true);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('popstate', pop, true);
    return () => {
      stopTracking();
      document.removeEventListener('click', outside, true);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('popstate', pop, true);
      // A new destination owns history now: never traverse away from its action.
      if (!popped && history.state?.nbEntrySearch === id)
        popEntrySearch(location.href);
    };
  }, [searching, id, finish]);
  return { searching, finish };
}
