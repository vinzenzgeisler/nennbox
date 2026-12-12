import { useEffect, useRef, type PointerEvent, type MouseEvent } from 'react';

const MOVE_TOLERANCE = 10;
/** How long after release the click that belongs to the press is still expected. */
const CLICK_GRACE = 350;

/**
 * Long press for touch lists. Spread the result on the pressable element. A
 * press that fired suppresses the click that follows it, and the browser's own
 * long-press menu is blocked for touch. The click is swallowed on the whole
 * document, not only on the pressed element: starting a selection usually
 * moves the layout, so the release can land on another row. The keyboard and
 * button alternative (a menu item, the "Auswählen" button) is the caller's job.
 */
export function useLongPress(onLongPress: () => void, delay = 500) {
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const shield = useRef<(() => void) | null>(null);
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    origin.current = null;
  };
  const dropShield = () => {
    shield.current?.();
    shield.current = null;
  };
  // A still-pending shield must not outlive the row.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      dropShield();
    },
    [],
  );
  const raiseShield = () => {
    dropShield();
    let expire: number | undefined;
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      dropShield();
    };
    // The release is watched on the document too: the layout may have moved
    // the finger off the pressed row before it lifts.
    const released = () => {
      window.clearTimeout(expire);
      expire = window.setTimeout(dropShield, CLICK_GRACE);
    };
    document.addEventListener('click', swallow, true);
    document.addEventListener('pointerup', released, true);
    document.addEventListener('pointercancel', released, true);
    shield.current = () => {
      window.clearTimeout(expire);
      document.removeEventListener('click', swallow, true);
      document.removeEventListener('pointerup', released, true);
      document.removeEventListener('pointercancel', released, true);
    };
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
        raiseShield();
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
  };
}
