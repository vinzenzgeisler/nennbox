import React from 'react';

/**
 * Bar that replaces the search while rows are being selected: "Fertig", the
 * count, "Alle", and the bulk actions underneath. It is a landmark so screen
 * readers announce the mode; focus lands on "Fertig" when it appears.
 */
export function SelectModeBar({
  label,
  summary,
  doneLabel,
  onDone,
  selectAllLabel,
  onSelectAll,
  allSelected = false,
  children,
}: {
  label: string;
  summary: string;
  doneLabel: string;
  onDone: () => void;
  selectAllLabel: string;
  onSelectAll: () => void;
  allSelected?: boolean;
  /** Bulk action buttons. */
  children?: React.ReactNode;
}) {
  const done = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => done.current?.focus(), []);
  return (
    <section className="nb-select-bar" role="region" aria-label={label}>
      <div className="nb-select-bar-head">
        <button
          type="button"
          ref={done}
          className="nb-select-bar-done"
          onClick={onDone}
        >
          {doneLabel}
        </button>
        <strong role="status">{summary}</strong>
        <button
          type="button"
          className="nb-select-bar-all"
          aria-pressed={allSelected}
          onClick={onSelectAll}
        >
          {selectAllLabel}
        </button>
      </div>
      {children && <div className="nb-select-bar-actions">{children}</div>}
    </section>
  );
}
