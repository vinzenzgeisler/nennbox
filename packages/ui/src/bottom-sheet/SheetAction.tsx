import React from 'react';
import { MobileGlyph } from '../mobile-shell/MobileGlyph.js';

/**
 * One row of a sheet that runs a command or leads on (chevron), e.g. in the
 * account sheet. `danger` sets the row apart as a destructive command.
 */
export function SheetAction({
  label,
  detail,
  chevron = false,
  danger = false,
  pressed,
  haspopup = false,
  onClick,
}: {
  label: string;
  /** Second line, e.g. the current event. */
  detail?: string | undefined;
  chevron?: boolean;
  danger?: boolean;
  pressed?: boolean | undefined;
  haspopup?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`nb-sheet-option${danger ? ' is-danger' : ''}`}
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      {...(haspopup ? { 'aria-haspopup': 'dialog' as const } : {})}
      onClick={onClick}
    >
      <span className="nb-sheet-option-label">
        {label}
        {detail && <small>{detail}</small>}
      </span>
      {chevron && <MobileGlyph name="chevron" />}
    </button>
  );
}
