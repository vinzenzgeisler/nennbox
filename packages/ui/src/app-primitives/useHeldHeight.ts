import {
  useCallback,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type RefObject,
} from 'react';

/**
 * Switching a settings page replaces its editor, which is empty until its data is loaded.
 * That collapses the content column, drags the sticky menu 16px and shifts everything below.
 * The column therefore keeps the height it had at the click until the new page stops changing.
 */
const SETTLE_MS = 250;
const MAX_MS = 2000;
const FRESH_MS = 3000;
/** Survives the remount of the layout when the target page brings its own layout (#456). */
let carried: { height: number; at: number } | null = null;
const releases = new WeakMap<HTMLElement, () => void>();

function hold(element: HTMLElement, height: number) {
  releases.get(element)?.();
  const view = element.ownerDocument.defaultView;
  if (!view) return;
  element.style.minHeight = `${height}px`;
  let settle = 0;
  const release = () => {
    observer.disconnect();
    view.clearTimeout(settle);
    view.clearTimeout(cap);
    element.style.minHeight = '';
    releases.delete(element);
  };
  const arm = () => {
    view.clearTimeout(settle);
    settle = view.setTimeout(release, SETTLE_MS);
  };
  const observer = new MutationObserver(arm);
  observer.observe(element, { subtree: true, childList: true });
  const cap = view.setTimeout(release, MAX_MS);
  releases.set(element, release);
  arm();
}

/** A new page starts at its top; holding the height must not carry the old scroll offset over. */
function scrollToTop(from: HTMLElement) {
  for (let node: Element | null = from; node; node = node.parentElement)
    if (node.scrollTop > 0) node.scrollTop = 0;
  const root = document.scrollingElement;
  if (root && root.scrollTop > 0) root.scrollTop = 0;
}

/** `selector` names the controls that switch the page; other clicks leave the height alone. */
export function useHeldHeight<T extends HTMLElement>(
  selector: string,
): [RefObject<T | null>, (event: MouseEvent) => void] {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const height = carried;
    carried = null;
    if (element && height && performance.now() - height.at < FRESH_MS)
      hold(element, height.height);
    // Timers and observer must not outlive the element (or its window, e.g. in tests).
    return () => {
      if (element) releases.get(element)?.();
    };
  }, []);
  const onClickCapture = useCallback(
    (event: MouseEvent) => {
      const element = ref.current;
      if (!element || !(event.target instanceof Element)) return;
      if (!event.target.closest(selector)) return;
      const height = element.offsetHeight;
      carried = { height, at: performance.now() };
      hold(element, height);
      scrollToTop(element);
    },
    [selector],
  );
  return [ref, onClickCapture];
}
