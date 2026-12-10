import React from 'react';
import { Icon, type IconName } from '../icon/Icon.js';
import { useLongPress } from './useLongPress.js';

export type MobileEntryTone = 'offen' | 'vor' | 'zu' | 'neg' | 'ab';
export type MobileEntryMissing = {
  key: string;
  /** Spoken and shown on long hover, e.g. "Zahlung fehlt". */
  label: string;
  icon: IconName;
};

/**
 * One uniform phone row: start number, name, status dot with class, and a
 * symbol per missing requirement. No thumbnail, no counters. The row is a
 * single button (tap opens, long press starts selecting); in selection mode it
 * becomes a checkbox. The "…" menu sits beside it, never inside.
 */
export function MobileEntryRow({
  number,
  numberLabel,
  name,
  detail,
  status,
  tone,
  missing,
  dimmed = false,
  opened = false,
  selecting,
  checked,
  selectLabel,
  onOpen,
  onToggle,
  onLongPress,
  menu,
  openActionId,
  children,
}: {
  number: string | null;
  /** Shown instead of the number when none is assigned, e.g. the wish. */
  numberLabel?: string | null;
  name: string;
  detail: string;
  status: string;
  tone: MobileEntryTone;
  missing: readonly MobileEntryMissing[];
  dimmed?: boolean;
  opened?: boolean;
  selecting: boolean;
  checked: boolean;
  selectLabel: string;
  onOpen: () => void;
  onToggle: () => void;
  onLongPress: () => void;
  menu?: React.ReactNode;
  openActionId?: string;
  /** Overlays that belong to this row, e.g. its status sheet. */
  children?: React.ReactNode;
}) {
  const press = useLongPress(onLongPress);
  return (
    <li
      className={`nb-mrow${dimmed ? ' is-dim' : ''}${opened ? ' is-opened' : ''}${checked ? ' is-checked' : ''}`}
    >
      <button
        type="button"
        className="nb-mrow-main"
        data-entry-action={openActionId}
        {...(selecting
          ? {
              role: 'checkbox',
              'aria-checked': checked,
              'aria-label': selectLabel,
            }
          : {})}
        {...press}
        onClick={selecting ? onToggle : onOpen}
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
        <span
          className={`nb-mrow-number${number ? '' : ' is-wish'}`}
          {...(number || !numberLabel
            ? {}
            : {
                title: 'Wunschnummer',
                'aria-label': `Wunschnummer ${numberLabel}`,
              })}
        >
          {number ?? numberLabel ?? '–'}
        </span>
        <span className="nb-mrow-text">
          <strong>{name}</strong>
          <span className="nb-mrow-sub">
            <i className="nb-mrow-dot" data-tone={tone} aria-hidden="true" />
            <span className="nb-mrow-status">{status}</span>
            <span aria-hidden="true">·</span>
            <span className="nb-mrow-detail">{detail}</span>
          </span>
        </span>
        {missing.length > 0 && (
          <span className="nb-mrow-missing">
            {missing.map((item) => (
              <span key={item.key} title={item.label}>
                <Icon name={item.icon} label={item.label} />
              </span>
            ))}
          </span>
        )}
      </button>
      {!selecting && menu}
      {children}
    </li>
  );
}
