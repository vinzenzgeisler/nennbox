import { useEffect, useRef, type RefObject } from 'react';

/** Below this covered height the visual viewport is not showing a keyboard. */
const KEYBOARD_MIN = 80;

/**
 * While the on-screen keyboard is open, keep the results reachable: the
 * search bar follows the visual viewport and the list below gets bottom
 * padding of the covered height, so the last results scroll above the keys.
 * `onClose` fires once when a keyboard that was open goes away (check mark on
 * the keyboard bar, swipe down), so the caller can end the search as well.
 */
export function useKeyboardInset(
  bar: RefObject<HTMLElement | null>,
  active: boolean,
  onClose?: () => void,
) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = bar.current;
    const list = element?.parentElement;
    if (!active || !viewport || !element || !list) return;
    const padding = list.style.paddingBottom;
    let opened = false;
    const update = () => {
      const covered = Math.max(
        0,
        Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
      );
      if (covered >= KEYBOARD_MIN) opened = true;
      else if (opened) {
        opened = false;
        close.current?.();
      }
      list.style.paddingBottom = covered ? `${covered}px` : padding;
      element.style.top = viewport.offsetTop
        ? `${Math.round(viewport.offsetTop)}px`
        : '';
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      list.style.paddingBottom = padding;
      element.style.top = '';
    };
  }, [bar, active]);
}
