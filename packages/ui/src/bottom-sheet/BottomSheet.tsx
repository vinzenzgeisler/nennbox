import React, { useEffect, useId, useRef } from 'react';
import { lockBodyScroll } from './scrollLock.js';
import { useSheetSwipe } from './useSheetSwipe.js';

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
  /** Spacious centered dialog on desktop; unchanged bottom sheet on phones. */
  size?: 'default' | 'wide';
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

/** A Back we triggered ourselves that has not arrived as `popstate` yet. */
let pendingBack: Promise<void> | null = null;

function sheetMarker(): unknown {
  return (window.history.state as Record<string, unknown> | null)?.[
    HISTORY_KEY
  ];
}

/** Drops our own entry; resolves once the browser has actually traversed. */
function popOwnEntry() {
  const done = new Promise<void>((resolve) => {
    const finish = () => {
      window.removeEventListener('popstate', finish);
      window.clearTimeout(fallback);
      resolve();
    };
    const fallback = window.setTimeout(finish, 500);
    window.addEventListener('popstate', finish);
  });
  pendingBack = done;
  void done.then(() => {
    if (pendingBack === done) pendingBack = null;
  });
  window.history.back();
}

type Entry = { id: string; length: number; href: string };

/** The entry of a closed sheet that is waiting to be removed. */
let idle: { entry: Entry; timer: number } | null = null;
/** Views apply their own URL changes (filters, search debounce) after a sheet closes. */
const SETTLE_MS = 250;

function intact(entry: Entry) {
  return (
    sheetMarker() === entry.id &&
    window.history.length === entry.length &&
    window.location.href === entry.href
  );
}

/**
 * Keeps one history entry per open sheet. The entry is pushed a tick after
 * opening, so a synchronous unmount/remount (React StrictMode) never touches
 * history. After closing, the entry is removed only once the view has settled
 * and left the URL and history alone - a view that changes the URL while the
 * sheet closes (e.g. choosing a filter) wins, and we never navigate away from
 * the page. A sheet opened meanwhile adopts the waiting entry; a new sheet
 * waits for a Back still in flight.
 */
function useSheetHistory(onPop: () => void) {
  const id = useId();
  useEffect(() => {
    let entry: Entry | null = null;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (pendingBack ?? Promise.resolve()).then(() => {
        if (cancelled) return;
        const state = (window.history.state ?? {}) as Record<string, unknown>;
        const next = { ...state, [HISTORY_KEY]: id };
        if (idle && intact(idle.entry)) {
          window.clearTimeout(idle.timer);
          idle = null;
          window.history.replaceState(next, '');
        } else {
          window.history.pushState(next, '');
        }
        entry = {
          id,
          length: window.history.length,
          href: window.location.href,
        };
      });
    }, 0);
    const onPopState = () => {
      if (!entry) return;
      // Our entry is still current (or a sheet below us went back to it).
      if (sheetMarker() === id) return;
      // Our entry is gone: Back was pressed. Entries of sheets opened on top
      // of this one are still present and keep it open.
      entry = null;
      onPop();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('popstate', onPopState);
      if (!entry) return;
      const waiting = entry;
      if (idle) window.clearTimeout(idle.timer);
      idle = {
        entry: waiting,
        timer: window.setTimeout(() => {
          idle = null;
          if (intact(waiting)) popOwnEntry();
        }, SETTLE_MS),
      };
    };
  }, [id]);
}

function Sheet({
  title,
  closeLabel,
  onClose,
  children,
  footer,
  size = 'default',
}: Omit<BottomSheetProps, 'open'>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useSheetHistory(() => close.current());
  const swipe = useSheetSwipe(ref, () => close.current());
  useEffect(() => lockBodyScroll(), []);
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
      className={`nb-bottom-sheet${size === 'wide' ? ' is-wide' : ''}`}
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
        <div className="nb-bottom-sheet-handle" {...swipe}>
          <span className="nb-bottom-sheet-grip" aria-hidden="true" />
        </div>
        <header {...swipe}>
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
