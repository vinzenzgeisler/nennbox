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
 */
export function BottomSheet({ open, ...props }: BottomSheetProps) {
  return open ? <Sheet {...props} /> : null;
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
