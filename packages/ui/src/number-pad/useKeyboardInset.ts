import { useEffect, type RefObject } from 'react';

/**
 * While the on-screen keyboard is open, keep the results reachable: the
 * search bar follows the visual viewport and the list below gets bottom
 * padding of the covered height, so the last results scroll above the keys.
 */
export function useKeyboardInset(
  bar: RefObject<HTMLElement | null>,
  active: boolean,
) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = bar.current;
    const list = element?.parentElement;
    if (!active || !viewport || !element || !list) return;
    const padding = list.style.paddingBottom;
    const update = () => {
      const covered = Math.max(
        0,
        Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
      );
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
