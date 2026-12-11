import React, { useEffect, useId, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export type BottomSheetProps = {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Sticky area below the scrolling content, e.g. the confirming button. */
  footer?: React.ReactNode;
};

/**
 * Modal sheet that rises from the bottom edge. A native modal dialog makes the
 * page inert, closes on Escape and on the platform back gesture (the `cancel`
 * event), and the explicit Tab handling keeps focus inside even where the
 * browser lets it escape to its own chrome. Focus returns to the opener.
 * Opening also adds a history entry so the browser Back button (iOS Safari has
 * no back gesture event for dialogs) closes the sheet instead of leaving the
 * page; closing by other means removes that entry again.
 */
export function BottomSheet({ open, ...props }: BottomSheetProps) {
  return open ? <Sheet {...props} /> : null;
}

const HISTORY_KEY = 'nbSheet';

/**
 * Keeps one history entry per open sheet. The push is deferred by a tick so a
 * synchronous unmount/remount (React StrictMode) never touches history.
 */
function useSheetHistory(onPop: () => void) {
  const id = useId();
  useEffect(() => {
    let pushed = false;
    const timer = window.setTimeout(() => {
      const state = (window.history.state ?? {}) as Record<string, unknown>;
      window.history.pushState({ ...state, [HISTORY_KEY]: id }, '');
      pushed = true;
    }, 0);
    const onPopState = () => {
      if (!pushed) return;
      const current = (
        window.history.state as Record<string, unknown> | null
      )?.[HISTORY_KEY];
      // Our entry is gone: Back was pressed. Entries of sheets opened on top
      // of this one are still present and keep it open.
      if (current === id) return;
      pushed = false;
      onPop();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', onPopState);
      const current = (
        window.history.state as Record<string, unknown> | null
      )?.[HISTORY_KEY];
      // Closed by button, backdrop or the parent: drop our entry, but only if
      // it is still the current one (never navigate away from the page).
      if (pushed && current === id) window.history.back();
    };
  }, [id]);
}

function Sheet({
  title,
  closeLabel,
  onClose,
  children,
  footer,
}: Omit<BottomSheetProps, 'open'>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useSheetHistory(() => close.current());
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const target =
      dialog.querySelector<HTMLElement>('[data-autofocus]') ??
      dialog
        .querySelector<HTMLElement>('.nb-bottom-sheet-body')
        ?.querySelector<HTMLElement>(FOCUSABLE) ??
      dialog.querySelector<HTMLElement>('.nb-bottom-sheet-close');
    target?.focus();
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="nb-bottom-sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close.current();
      }}
      onClick={(event) => {
        // A tap on the dimmed backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) close.current();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close.current();
          return;
        }
        if (event.key !== 'Tab') return;
        const items = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
        ).filter((item) => !item.closest('[hidden], [inert]'));
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        const active = document.activeElement;
        if (
          event.shiftKey &&
          (active === first || !ref.current?.contains(active))
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (active === last || !ref.current?.contains(active))
        ) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="nb-bottom-sheet-panel">
        <span className="nb-bottom-sheet-grip" aria-hidden="true" />
        <header>
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="nb-bottom-sheet-close"
            aria-label={closeLabel}
            onClick={() => close.current()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div className="nb-bottom-sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}
