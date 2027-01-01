import { useEffect, useMemo, useRef } from 'react';

/** Furthest pull (px) beyond the action width. */
const OVERPULL = 16;

type Direction = 'left' | 'right' | null;

/** Pointer moves paint once per frame, without rerendering list content. */
export function useRowSwipeMotion() {
  const ref = useRef<HTMLButtonElement>(null);
  const frame = useRef<number | null>(null);
  const motion = useMemo(() => {
    const stop = () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
    const width = () =>
      ref.current?.parentElement
        ?.querySelector('.nb-mrow-swipe-action')
        ?.getBoundingClientRect().width || 56;
    const distance = (direction: Direction) =>
      direction ? width() * (direction === 'right' ? 1 : -1) : 0;
    const paint = (offset: number) =>
      ref.current?.parentElement?.style.setProperty(
        '--nb-row-offset',
        `${offset}px`,
      );
    return {
      distance,
      stop,
      drag(offset: number) {
        stop();
        ref.current?.setAttribute('data-row-dragging', '');
        frame.current = requestAnimationFrame(() => {
          frame.current = null;
          const limit = width();
          const amount = Math.abs(offset);
          // Direct tracking to the action width; beyond it light resistance
          // with a hard cap, so the row never uncovers more than the action
          // surface behind it.
          const extra = Math.min(Math.max(0, amount - limit) * 0.15, OVERPULL);
          paint(Math.sign(offset) * (Math.min(amount, limit) + extra));
        });
      },
      settle(direction: Direction) {
        stop();
        ref.current?.removeAttribute('data-row-dragging');
        paint(distance(direction));
      },
    };
  }, []);
  useEffect(() => motion.stop, [motion]);
  return { ref, motion };
}
