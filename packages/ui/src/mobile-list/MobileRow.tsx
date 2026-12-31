import React from 'react';
import { useRowGesture, type RowSwipeProps } from './useRowGesture.js';
import { RowSwipeActions } from './RowSwipeActions.js';
import type { MobileEntryTone } from './MobileEntryRow.js';

/**
 * Generic compact phone row for lists other than entries (open items, bookings,
 * tickets, campaigns): title, one line of detail, an optional value on the
 * right and an optional status dot. Same shape and touch behavior as
 * MobileEntryRow: the row is one button (tap opens); with `onLongPress` a long
 * press starts selecting and the row turns into a checkbox. The "…" menu sits
 * beside the button, never inside it.
 */
export function MobileRow({
  title,
  openLabel,
  detail,
  value,
  valueNote,
  tone,
  emphasis = false,
  dimmed = false,
  disabled = false,
  selecting = false,
  checked = false,
  selectLabel,
  onOpen,
  onToggle,
  onLongPress,
  menu,
  swipeMenu = true,
  children,
  swipeRight,
  swipeLeft,
}: RowSwipeProps & {
  title: string;
  openLabel?: string;
  /** Second line, e.g. "Offen · Überweisung". */
  detail?: React.ReactNode;
  /** Right-aligned figure such as an amount or a time. */
  value?: React.ReactNode;
  valueNote?: React.ReactNode;
  tone?: MobileEntryTone;
  /** Bold title and a dot for items that need attention, e.g. unread tickets. */
  emphasis?: boolean;
  dimmed?: boolean;
  /** Visible but not selectable while selecting, e.g. an item without an open amount. */
  disabled?: boolean;
  selecting?: boolean;
  checked?: boolean;
  /** Spoken name of the checkbox while selecting. */
  selectLabel?: string;
  onOpen: () => void;
  onToggle?: () => void;
  onLongPress?: () => void;
  menu?: React.ReactNode;
  /** Disable only when the opened sheet exposes the same keyboard-accessible actions. */
  swipeMenu?: boolean;
  children?: React.ReactNode;
}) {
  const gesture = useRowGesture({
    swipeRight,
    swipeLeft,
    selecting: selecting || disabled,
    onLongPress,
  });
  return (
    <li
      data-swipe={gesture.direction ?? undefined}
      className={`nb-mrow nb-mrow-plain${dimmed ? ' is-dim' : ''}${checked ? ' is-checked' : ''}${emphasis ? ' is-emphasis' : ''}`}
    >
      <button
        type="button"
        className="nb-mrow-main"
        ref={gesture.ref}
        data-row-swipe={gesture.enabled ? '' : undefined}
        disabled={disabled && selecting}
        {...(selecting
          ? {
              role: 'checkbox',
              'aria-checked': checked,
              'aria-label': selectLabel ?? title,
            }
          : { 'aria-label': openLabel })}
        {...gesture.handlers}
        onClick={selecting && onToggle ? onToggle : onOpen}
      >
        {selecting && (
          <span className="nb-mrow-check" aria-hidden="true">
            {checked && (
              <svg viewBox="0 0 24 24">
                <path d="M5 12l4.5 4.5L19 7" />
              </svg>
            )}
          </span>
        )}
        <span className="nb-mrow-text">
          <strong>{title}</strong>
          {detail && (
            <span className="nb-mrow-sub">
              {tone && (
                <i
                  className="nb-mrow-dot"
                  data-tone={tone}
                  aria-hidden="true"
                />
              )}
              <span className="nb-mrow-detail">{detail}</span>
            </span>
          )}
        </span>
        {value !== undefined && (
          <span className="nb-mrow-value">
            <strong>{value}</strong>
            {valueNote && <small>{valueNote}</small>}
          </span>
        )}
      </button>
      {!selecting && (
        <RowSwipeActions
          swipeRight={swipeRight}
          swipeLeft={swipeLeft}
          revealed={gesture.direction}
          disabled={gesture.dragging}
          close={gesture.close}
          menu={swipeMenu && !menu}
        />
      )}
      {!selecting && menu}
      {children}
    </li>
  );
}
