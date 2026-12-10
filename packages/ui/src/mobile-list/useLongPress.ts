import { useRef, type PointerEvent, type MouseEvent } from 'react';

const MOVE_TOLERANCE = 10;

/**
 * Long press for touch lists. Spread the result on the pressable element. A
 * press that fired suppresses the click that follows it, and the browser's own
 * long-press menu is blocked for touch. The keyboard and button alternative
 * (a menu item, the "Auswählen" button) is the caller's job.
 */
export function useLongPress(onLongPress: () => void, delay = 500) {
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    origin.current = null;
  };
  return {
    onPointerDown(event: PointerEvent) {
      // Mouse and pen users have the menu and the keyboard; only touch long-presses.
      if (event.pointerType !== 'touch') return;
      fired.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        fired.current = true;
        timer.current = undefined;
        onLongPress();
      }, delay);
    },
    onPointerMove(event: PointerEvent) {
      const start = origin.current;
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) >
          MOVE_TOLERANCE
      )
        cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(event: MouseEvent) {
      if (fired.current || timer.current !== undefined) event.preventDefault();
    },
    onClickCapture(event: MouseEvent) {
      if (!fired.current) return;
      fired.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
