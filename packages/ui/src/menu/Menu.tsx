import React, { useEffect, useRef } from 'react';
import { Icon } from '../icon/Icon.js';

export function Menu({
  label,
  children,
  onOpenChange,
  summary,
}: {
  label: string;
  children: React.ReactNode;
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** Text trigger with a viewport-positioned disclosure, including inside scrollable tables. */
  summary?: React.ReactNode;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const disclosureRef = useRef<HTMLDivElement>(null);
  const items = () =>
    Array.from(
      detailsRef.current?.querySelectorAll<HTMLElement>(
        '[role^="menuitem"]:not(:disabled)',
      ) ?? [],
    );
  const close = () => {
    if (detailsRef.current) detailsRef.current.open = false;
    summaryRef.current?.focus();
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && detailsRef.current?.open) {
        event.preventDefault();
        event.stopImmediatePropagation();
        detailsRef.current.open = false;
        summaryRef.current?.focus();
      }
    };
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !detailsRef.current?.contains(event.target)
      )
        if (detailsRef.current) detailsRef.current.open = false;
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', outside);
    const reposition = (event: Event) => {
      if (
        event.target instanceof Node &&
        disclosureRef.current?.contains(event.target)
      )
        return;
      if (summary && detailsRef.current) detailsRef.current.open = false;
    };
    window.addEventListener('resize', reposition);
    document.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', reposition);
      document.removeEventListener('scroll', reposition, true);
    };
  }, [summary]);
  return (
    <details
      ref={detailsRef}
      className="nb-menu"
      data-text-label={summary ? '' : undefined}
      onClick={(event) => event.stopPropagation()}
      onToggle={() => {
        const open = Boolean(detailsRef.current?.open);
        if (open && summary && summaryRef.current && disclosureRef.current) {
          const rect = summaryRef.current.getBoundingClientRect();
          const disclosure = disclosureRef.current;
          disclosure.style.left =
            Math.max(
              0,
              Math.min(rect.left, window.innerWidth - disclosure.offsetWidth),
            ) + 'px';
          disclosure.style.top = rect.bottom + 'px';
          disclosure.style.maxHeight =
            Math.max(0, window.innerHeight - rect.bottom) + 'px';
        }
        onOpenChange?.(open);
        if (open && document.activeElement === summaryRef.current)
          items()[0]?.focus();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const buttons = items();
        const index = buttons.indexOf(document.activeElement as HTMLElement);
        if (event.key === 'Tab') {
          if (detailsRef.current) detailsRef.current.open = false;
          return;
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          detailsRef.current!.open = true;
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? buttons.length - 1
                : index < 0
                  ? event.key === 'ArrowUp'
                    ? buttons.length - 1
                    : 0
                  : (index +
                      (event.key === 'ArrowDown' ? 1 : -1) +
                      buttons.length) %
                    buttons.length;
          buttons[next]?.focus();
        } else if (detailsRef.current?.open && event.key.length === 1) {
          const target = buttons.find(
            (button) =>
              button.dataset.shortcut?.toLowerCase() ===
              event.key.toLowerCase(),
          );
          if (target) {
            event.preventDefault();
            event.stopPropagation();
            target.click();
          }
        }
      }}
    >
      <summary ref={summaryRef} aria-label={label} aria-haspopup="menu">
        {summary ?? <Icon name="more" />}
      </summary>
      <div
        ref={disclosureRef}
        className="nb-menu-disclosure"
        role="menu"
        aria-label={label}
        onClickCapture={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('button:not(:disabled), a')
          )
            close();
        }}
      >
        {children}
      </div>
    </details>
  );
}

export function MenuItem({
  children,
  onClick,
  shortcut,
  tone = 'default',
  disabled,
  checked,
}: {
  children: React.ReactNode;
  onClick?: (() => void) | undefined;
  shortcut?: string;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  checked?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      onClick={onClick}
      data-shortcut={shortcut}
      data-tone={tone}
      disabled={disabled}
    >
      <span>{children}</span>
      {checked && <span aria-hidden="true">✓</span>}
      {shortcut && (
        <kbd aria-hidden="true">{shortcut === 'Enter' ? '↵' : shortcut}</kbd>
      )}
    </button>
  );
}
