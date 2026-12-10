import React from 'react';

export type NumberPadLabels = {
  clear: string;
  backspace: string;
};

/**
 * Digit keys in the layout of the event-mode "Finden" design (X3): 3 × 4 grid,
 * "Leeren", 0, "←". Controlled by the caller; reused by every number lookup.
 */
export function NumberPad({
  value,
  onChange,
  labels,
  maxLength = 6,
}: {
  value: string;
  onChange: (value: string) => void;
  labels: NumberPadLabels;
  maxLength?: number;
}) {
  const digit = (key: string) => (
    <button
      type="button"
      key={key}
      className="nb-number-pad-key"
      onClick={() => value.length < maxLength && onChange(value + key)}
    >
      {key}
    </button>
  );
  return (
    <div className="nb-number-pad" role="group" aria-label="Ziffernblock">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit)}
      <button
        type="button"
        className="nb-number-pad-key is-action"
        disabled={!value}
        onClick={() => onChange('')}
      >
        {labels.clear}
      </button>
      {digit('0')}
      <button
        type="button"
        className="nb-number-pad-key is-action"
        aria-label={labels.backspace}
        disabled={!value}
        onClick={() => onChange(value.slice(0, -1))}
      >
        ←
      </button>
    </div>
  );
}
