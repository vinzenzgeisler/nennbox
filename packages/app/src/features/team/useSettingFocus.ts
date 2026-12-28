import { useEffect, type RefObject } from 'react';

/** Async editors retain their own loading lifecycle; focus the named field once mounted. */
export function useSettingFocus(
  root: RefObject<HTMLElement | null>,
  field: string,
  section: string,
) {
  useEffect(() => {
    if (!field || !root.current) return;
    const host = root.current;
    const normalize = (text: string) =>
      text.toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();
    const target = normalize(field);
    const reveal = () => {
      const collapsed = Array.from(
        host.querySelectorAll<HTMLButtonElement>(
          'button[aria-expanded="false"]',
        ),
      ).find((button) =>
        normalize(
          button.getAttribute('aria-label') ?? button.textContent ?? '',
        ).includes(target),
      );
      if (collapsed) {
        collapsed.click();
        return false;
      }
      const candidates = Array.from(
        host.querySelectorAll<HTMLElement>(
          'label, [aria-label], h2, h3, legend, .nb-app-value-label',
        ),
      );
      const match =
        candidates.find(
          (element) =>
            normalize(
              element.getAttribute('aria-label') ?? element.textContent ?? '',
            ) === target,
        ) ??
        candidates.find((element) =>
          normalize(
            element.getAttribute('aria-label') ?? element.textContent ?? '',
          ).includes(target),
        );
      if (!match) return false;
      let parent = match.parentElement;
      while (parent && parent !== host) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
        parent = parent.parentElement;
      }
      match.scrollIntoView?.({ block: 'center' });
      const control = match.matches('input, select, textarea, button')
        ? match
        : match.querySelector<HTMLElement>('input, select, textarea, button');
      if (control) control.focus({ preventScroll: true });
      else {
        match.tabIndex = -1;
        match.focus({ preventScroll: true });
      }
      return true;
    };
    if (reveal()) return;
    const observer = new MutationObserver(() => {
      if (reveal()) observer.disconnect();
    });
    observer.observe(host, { subtree: true, childList: true });
    const timeout = window.setTimeout(() => observer.disconnect(), 15000);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, [root, field, section]);
}
