import React from 'react';
import { MobileGlyph } from '../mobile-shell/MobileGlyph.js';
import { useRowGesture, type RowSwipeProps } from './useRowGesture.js';
import { RowSwipeActions } from './RowSwipeActions.js';
import { AppThumb } from '../app-primitives/AppPrimitives.js';

export type MobileEntryTone = 'offen' | 'vor' | 'zu' | 'neg' | 'ab';
export type MobileEntryMissing = {
  key: string;
  /** Spoken, e.g. "Zahlung fehlt". */
  label: string;
  /** Shown after "Fehlt:", e.g. "Startgeld"; for a warning its reasons. */
  short: string;
  /** A warning is shown as its own "Warnung: …" line, not as something missing. */
  kind?: 'warning';
};

/** More than this many open items collapse into "+ n". */
const SHOWN_MISSING = 2;

/**
 * One uniform phone row inside an inset group (#316, #505): vehicle photo (fixed
 * size, calm placeholder without one), name with a status pill, start number and
 * class in the meta line, "Fehlt: …" as text, chevron. No "…" per row. The row is a single button (tap opens, long press starts selecting); in
 * selection mode it becomes a checkbox.
 */
export function MobileEntryRow({
  number,
  numberLabel,
  imageUrl,
  name,
  detail,
  requested,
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
  openActionId,
  children,
  swipeRight,
  swipeLeft,
  menu,
}: RowSwipeProps & {
  number: string | null;
  /** Shown instead of the number when none is assigned, e.g. the wish. */
  numberLabel?: string | null;
  /** Vehicle photo of the entry; a placeholder shows without one. */
  imageUrl?: string | null;
  name: string;
  detail: string;
  requested?: string | null;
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
  openActionId?: string;
  /** Overlays that belong to this row, e.g. its status sheet. */
  children?: React.ReactNode;
  menu?: React.ReactNode;
}) {
  const gesture = useRowGesture({
    swipeRight,
    swipeLeft,
    selecting,
    onLongPress,
  });
  const gaps = missing.filter((item) => item.kind !== 'warning');
  const warnings = missing.filter((item) => item.kind === 'warning');
  return (
    <li
      data-swipe={gesture.direction ?? undefined}
      className={`nb-mrow${dimmed ? ' is-dim' : ''}${opened ? ' is-opened' : ''}${checked ? ' is-checked' : ''}`}
    >
      <button
        type="button"
        className="nb-mrow-main"
        ref={gesture.ref}
        data-row-swipe={gesture.enabled ? '' : undefined}
        data-entry-action={openActionId}
        {...(selecting
          ? {
              role: 'checkbox',
              'aria-checked': checked,
              'aria-label': selectLabel,
            }
          : {})}
        {...gesture.handlers}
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
        <span className="nb-mrow-photo" aria-hidden="true">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt=""
              width={48}
              height={48}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <AppThumb />
          )}
        </span>
        <span className="nb-mrow-text">
          <span className="nb-mrow-l1">
            <strong>{name}</strong>
            <span className="nb-mrow-pill" data-tone={tone}>
              {status}
            </span>
          </span>
          <span className="nb-mrow-detail">
            {(number || numberLabel) && (
              <>
                <span
                  className={`nb-mrow-number${number ? '' : ' is-wish'}`}
                  {...(number
                    ? {}
                    : {
                        title: 'Wunschnummer',
                        'aria-label': `Wunschnummer ${numberLabel}`,
                      })}
                >
                  {number ? `Nr. ${number}` : `Wunsch ${numberLabel}`}
                </span>
                {' · '}
              </>
            )}
            {detail}
          </span>
          {requested && <span className="nb-mrow-requested">{requested}</span>}
          {gaps.length > 0 && (
            <span className="nb-mrow-missing" aria-hidden="true">
              Fehlt:{' '}
              {gaps
                .slice(0, SHOWN_MISSING)
                .map((m) => m.short)
                .join(' · ')}
              {gaps.length > SHOWN_MISSING &&
                ` + ${gaps.length - SHOWN_MISSING}`}
            </span>
          )}
          {warnings.map((item) => (
            <span key={item.key} className="nb-mrow-warning" aria-hidden="true">
              {item.short}
            </span>
          ))}
          {missing.length > 0 && (
            <span className="nb-visually-hidden">
              {missing.map((m) => m.label).join(', ')}
            </span>
          )}
        </span>
        {!selecting && (
          <MobileGlyph name="chevron" className="nb-mrow-chevron" />
        )}
      </button>
      {!selecting && (
        <RowSwipeActions
          swipeRight={swipeRight}
          swipeLeft={swipeLeft}
          revealed={gesture.direction}
          disabled={gesture.dragging}
          close={gesture.close}
          menu={!menu}
        />
      )}
      {!selecting && menu}
      {children}
    </li>
  );
}
