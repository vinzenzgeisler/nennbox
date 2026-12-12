import React from 'react';

export type FilterChip = {
  id: string;
  label: string;
  /** Opens its chooser (e.g. the status sheet). */
  onPress?: () => void;
  /** Present for removable chips; the × button speaks this label. */
  removeLabel?: string;
  onRemove?: () => void;
  haspopup?: boolean;
  /** Spoken name when it explains more than the visible label (which it must contain). */
  ariaLabel?: string;
};

/** Row of tappable chips under the phone search: one chooser chip plus removable filters. */
export function FilterChips({
  label,
  chips,
}: {
  label: string;
  chips: readonly FilterChip[];
}) {
  return (
    <div className="nb-filter-chips" role="group" aria-label={label}>
      {chips.map((chip) =>
        chip.onRemove ? (
          <button
            type="button"
            key={chip.id}
            className="nb-filter-chip is-removable"
            aria-label={chip.removeLabel}
            onClick={chip.onRemove}
          >
            {chip.label}
            <span aria-hidden="true">×</span>
          </button>
        ) : (
          <button
            type="button"
            key={chip.id}
            className="nb-filter-chip"
            {...(chip.haspopup ? { 'aria-haspopup': 'dialog' as const } : {})}
            {...(chip.ariaLabel ? { 'aria-label': chip.ariaLabel } : {})}
            onClick={chip.onPress}
          >
            {chip.label}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 10l5 5 5-5" />
            </svg>
          </button>
        ),
      )}
    </div>
  );
}
