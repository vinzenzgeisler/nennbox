import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { useLongPress } from './useLongPress.js';
import { useRowSwipeMotion } from './useRowSwipeMotion.js';

export type RowSwipeAction = { label: string; onAction: () => void };
export type RowSwipeProps = {
  /** Reveals an action; releasing never invokes the callback. */
  swipeRight?: RowSwipeAction | undefined;
  swipeLeft?: RowSwipeAction | undefined;
};
type Direction = 'left' | 'right' | null;
const EDGE_GUARD = 24;

/** Native vertical scrolling and pinch zoom always win over ambiguous intent. */
export function useRowGesture({
  swipeRight,
  swipeLeft,
  selecting,
  onLongPress,
}: RowSwipeProps & {
  selecting?: boolean;
  onLongPress?: (() => void) | undefined;
}) {
  const [revealed, setRevealed] = useState<Direction>(null);
  const [preview, setPreview] = useState<Direction>(null);
  const { ref, motion } = useRowSwipeMotion();
  const start = useRef<{
    x: number;
    y: number;
    id: number;
    offset: number;
    axis?: 'x' | 'y';
  } | null>(null);
  const suppressUntil = useRef(0);
  const shield = useRef<(() => void) | null>(null);
  const enabled = !selecting && Boolean(swipeLeft || swipeRight);
  if (!enabled && (revealed || preview)) {
    setRevealed(null);
    setPreview(null);
  }
  const close = useCallback(() => {
    start.current = null;
    suppressUntil.current = 0;
    setRevealed(null);
    setPreview(null);
    motion.settle(null);
  }, [motion]);
  useEffect(() => {
    if (!enabled) {
      start.current = null;
      motion.settle(null);
    }
  }, [enabled, motion]);
  useEffect(() => {
    if (!revealed && !preview) return;
    const outside = (event: Event) => {
      if (!ref.current?.parentElement?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', outside, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', outside, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
    };
  }, [close, preview, ref, revealed]);
  useEffect(() => () => shield.current?.(), []);
  const shieldClick = () => {
    shield.current?.();
    const swallow = (event: MouseEvent) => {
      if (event.detail === 0) return; // Keyboard activation stays available.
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
    close();
    onLongPress?.();
  });
  const cancel = () => {
    close();
    press.onPointerCancel();
  };
  const directionFor = (offset: number): Direction =>
    offset > 0 && swipeRight
      ? 'right'
      : offset < 0 && swipeLeft
        ? 'left'
        : null;
  return {
    ref,
    enabled,
    revealed: enabled ? revealed : null,
    direction: enabled ? (preview ?? revealed) : null,
    dragging: Boolean(preview),
    close,
    handlers: {
      onPointerDown(event: PointerEvent) {
        press.onPointerCancel();
        start.current = null;
        suppressUntil.current = 0;
        if (event.pointerType !== 'touch') return;
        if (event.isPrimary === false) {
          cancel();
          return;
        }
        if (onLongPress) press.onPointerDown(event);
        // Leave both viewport edges to native browser back/forward navigation.
        if (
          event.clientX < EDGE_GUARD ||
          event.clientX > window.innerWidth - EDGE_GUARD
        )
          return;
        if (enabled) {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          start.current = {
            x: event.clientX,
            y: event.clientY,
            id: event.pointerId,
            offset: motion.distance(revealed),
          };
        }
      },
      onPointerMove(event: PointerEvent) {
        press.onPointerMove(event);
        const origin = start.current;
        if (!origin || origin.id !== event.pointerId) return;
        const dx = event.clientX - origin.x;
        const x = Math.abs(dx);
        const y = Math.abs(event.clientY - origin.y);
        // Earlier horizontal acceptance, but never upgrade vertical/diagonal intent.
        if (!origin.axis && Math.max(x, y) >= 8)
          origin.axis = x > y * 1.4 ? 'x' : 'y';
        if (origin.axis === 'y') {
          press.onPointerCancel();
          return;
        }
        if (origin.axis === 'x') {
          press.onPointerCancel();
          const offset = origin.offset + dx;
          const direction = directionFor(offset);
          setPreview(direction);
          motion.drag(direction ? offset : 0);
          suppressUntil.current = Date.now() + 400;
        }
      },
      onPointerUp(event: PointerEvent) {
        const origin = start.current;
        if (origin && origin.id !== event.pointerId) return;
        press.onPointerUp();
        start.current = null;
        if (!origin || origin.axis !== 'x') return;
        const offset = origin.offset + event.clientX - origin.x;
        const direction = Math.abs(offset) >= 56 ? directionFor(offset) : null;
        setPreview(null);
        setRevealed(direction);
        motion.settle(direction);
        suppressUntil.current = Date.now() + 400;
        shieldClick();
      },
      onPointerCancel: cancel,
      onLostPointerCapture() {
        // Normal implicit capture release follows pointerup and must not close it.
        if (start.current) cancel();
      },
      onContextMenu: press.onContextMenu,
      onClickCapture(event: React.MouseEvent) {
        if (event.detail > 0 && Date.now() < suppressUntil.current) {
          event.preventDefault();
          event.stopPropagation();
          suppressUntil.current = 0;
        } else if (revealed) close();
      },
      onKeyDown(event: React.KeyboardEvent) {
        if (event.key === 'Escape') close();
      },
    },
  };
}
