import { useEffect, useMemo, useRef } from 'react';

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
          // Direct tracking to the action width; light resistance beyond it.
          paint(
            Math.sign(offset) *
              (Math.min(amount, limit) + Math.max(0, amount - limit) * 0.15),
          );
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
