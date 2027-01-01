import { useMemo, useRef } from 'react';
import type { PointerEvent, RefObject } from 'react';
import { sheetOffset, shouldCloseSheet } from './sheetSwipe.js';

const SPRING_MS = 220;

function reducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Swipe-down-to-close for the grip and header of a sheet. The sheet follows the
 * finger (via the `translate` property, so the entry animation is untouched),
 * closes past a distance or flick speed, and otherwise springs back. With
 * reduced motion the sheet does not animate: it closes or snaps back at once.
 */
export function useSheetSwipe(
  sheet: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const drag = useRef<{
    id: number;
    y: number;
    last: { y: number; t: number };
    velocity: number;
  } | null>(null);
  return useMemo(() => {
    const set = (offset: number, animate: boolean) => {
      const el = sheet.current;
      if (!el) return;
      el.style.transition =
        animate && !reducedMotion()
          ? `translate ${SPRING_MS}ms var(--nb-ease-out)`
          : 'none';
      el.style.translate = offset ? `0 ${offset}px` : '';
    };
    const end = (event: PointerEvent, cancelled: boolean) => {
      const state = drag.current;
      if (!state || state.id !== event.pointerId) return;
      drag.current = null;
      const distance = Math.max(0, event.clientY - state.y);
      if (!cancelled && shouldCloseSheet(distance, state.velocity)) {
        onClose();
        return;
      }
      set(0, true);
    };
    return {
      onPointerDown(event: PointerEvent) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if ((event.target as HTMLElement).closest('button, a, input')) return;
        drag.current = {
          id: event.pointerId,
          y: event.clientY,
          last: { y: event.clientY, t: event.timeStamp },
          velocity: 0,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      },
      onPointerMove(event: PointerEvent) {
        const state = drag.current;
        if (!state || state.id !== event.pointerId) return;
        const dt = event.timeStamp - state.last.t;
        if (dt > 0) state.velocity = (event.clientY - state.last.y) / dt;
        state.last = { y: event.clientY, t: event.timeStamp };
        set(sheetOffset(event.clientY - state.y), false);
      },
      onPointerUp: (event: PointerEvent) => end(event, false),
      onPointerCancel: (event: PointerEvent) => end(event, true),
    };
  }, [sheet, onClose]);
}
