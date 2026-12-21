import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useLongPress } from './useLongPress.js';

export type RowSwipeAction = { label: string; onAction: () => void };
export type RowSwipeProps = {
  /** Reveals an action; releasing never invokes the callback. */
  swipeRight?: RowSwipeAction | undefined;
  swipeLeft?: RowSwipeAction | undefined;
};

/** Touch only. Lock vertical scrolling before accepting horizontal intent. */
export function useRowGesture({
  swipeRight,
  swipeLeft,
  selecting,
  onLongPress,
}: RowSwipeProps & {
  selecting?: boolean;
  onLongPress?: (() => void) | undefined;
}) {
  const [revealed, setRevealed] = useState<'left' | 'right' | null>(null);
  const start = useRef<{
    x: number;
    y: number;
    id: number;
    axis?: 'x' | 'y';
  } | null>(null);
  const suppressUntil = useRef(0);
  const shield = useRef<(() => void) | null>(null);
  useEffect(() => () => shield.current?.(), []);
  const shieldClick = () => {
    shield.current?.();
    const swallow = (event: MouseEvent) => {
      if (event.detail === 0) return; // Keyboard activation must stay available.
      event.preventDefault();
      event.stopPropagation();
      cleanup();
    };
    const timer = window.setTimeout(() => cleanup(), 400);
    const cleanup = () => {
      document.removeEventListener('click', swallow, true);
      document.removeEventListener('pointerdown', cleanup, true);
      window.clearTimeout(timer);
      shield.current = null;
    };
    document.addEventListener('click', swallow, true);
    document.addEventListener('pointerdown', cleanup, true);
    shield.current = cleanup;
  };
  const press = useLongPress(() => {
    start.current = null;
    setRevealed(null);
    onLongPress?.();
  });
  const enabled = !selecting && Boolean(swipeLeft || swipeRight);
  const cancel = () => {
    start.current = null;
    press.onPointerCancel();
  };
  return {
    revealed: enabled ? revealed : null,
    close: () => setRevealed(null),
    handlers: {
      onPointerDown(event: PointerEvent) {
        cancel();
        suppressUntil.current = 0;
        if (event.pointerType !== 'touch' || event.isPrimary === false) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        if (onLongPress) press.onPointerDown(event);
        if (enabled)
          start.current = {
            x: event.clientX,
            y: event.clientY,
            id: event.pointerId,
          };
      },
      onPointerMove(event: PointerEvent) {
        press.onPointerMove(event);
        const origin = start.current;
        if (!origin || origin.id !== event.pointerId) return;
        const x = Math.abs(event.clientX - origin.x);
        const y = Math.abs(event.clientY - origin.y);
        if (!origin.axis && Math.max(x, y) > 10)
          origin.axis = x > y * 1.4 ? 'x' : 'y';
        if (origin.axis === 'x') suppressUntil.current = Date.now() + 400;
      },
      onPointerUp(event: PointerEvent) {
        press.onPointerUp();
        const origin = start.current;
        start.current = null;
        if (!origin || origin.id !== event.pointerId || origin.axis !== 'x')
          return;
        const delta = event.clientX - origin.x;
        const direction = delta > 0 ? 'right' : 'left';
        if (
          Math.abs(delta) >= 56 &&
          (direction === 'right' ? swipeRight : swipeLeft)
        )
          setRevealed(direction);
        else setRevealed(null);
        suppressUntil.current = Date.now() + 400;
        shieldClick();
      },
      onPointerCancel: cancel,
      // Captured touch delivery continues outside the row; cancellation is explicit.
      onLostPointerCapture: cancel,
      onContextMenu: press.onContextMenu,
      onClickCapture(event: React.MouseEvent) {
        if (event.detail > 0 && Date.now() < suppressUntil.current) {
          event.preventDefault();
          event.stopPropagation();
          suppressUntil.current = 0;
        }
      },
      onKeyDown(event: React.KeyboardEvent) {
        if (event.key === 'Escape') setRevealed(null);
      },
    },
  };
}
