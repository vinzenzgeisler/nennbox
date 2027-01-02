import React, { useEffect, useId, useRef } from 'react';
import { Icon } from '../icon/Icon.js';
import { NumberPad } from './NumberPad.js';
import { useKeyboardInset } from './useKeyboardInset.js';

export type NumberPadSearchLabels = {
  search: string;
  placeholder: string;
  clear: string;
  /** Only needed with the number pad ("123" switch). */
  numberMode?: string;
  textMode?: string;
  backspace?: string;
  done?: string;
};

/**
 * Search bar that stays pinned at the top of a list. The "123" switch hides the
 * on-screen keyboard and docks the number pad instead (cash desk). Without
 * `onNumericChange` there is no switch and no pad: a plain system-keyboard
 * search (entry list, owner decision #487).
 */
export function NumberPadSearch({
  value,
  onChange,
  numeric = false,
  onNumericChange,
  labels,
  actions,
  autoFocus = false,
  onKeyboardClose,
}: {
  value: string;
  onChange: (value: string) => void;
  numeric?: boolean;
  onNumericChange?: (numeric: boolean) => void;
  labels: NumberPadSearchLabels;
  /** Trailing controls of the bar, e.g. filter button and menu. */
  actions?: React.ReactNode;
  /** Phone search mode: opened by the round search button, focuses the field at once. */
  autoFocus?: boolean;
  /** The system keyboard went away (not the number pad): end the search. */
  onKeyboardClose?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const padId = useId();
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root, autoFocus && !numeric, onKeyboardClose);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  return (
    <div
      ref={root}
      className={`nb-number-search${numeric ? ' is-numeric' : ''}${autoFocus ? ' is-searching' : ''}`}
    >
      <div className="nb-number-search-bar" role="search">
        <label className="nb-number-search-field">
          <Icon name="search" />
          <span className="nb-visually-hidden">{labels.search}</span>
          <input
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            name="nb-entry-search"
            maxLength={120}
            placeholder={labels.placeholder}
            value={value}
            readOnly={numeric}
            inputMode={numeric ? 'none' : 'search'}
            onChange={(event) => onChange(event.target.value)}
          />
          {value && (
            <button
              type="button"
              className="nb-number-search-clear"
              aria-label={labels.clear}
              onClick={() => {
                onChange('');
                if (!numeric) input.current?.focus();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 7l10 10M17 7L7 17" />
              </svg>
            </button>
          )}
        </label>
        {onNumericChange && (
          <button
            type="button"
            className="nb-number-search-mode"
            aria-pressed={numeric}
            aria-controls={padId}
            aria-label={numeric ? labels.textMode : labels.numberMode}
            onClick={() => {
              const next = !numeric;
              // The pad types digits only; leftover text would be un-editable there.
              if (next && /\D/.test(value)) onChange('');
              onNumericChange(next);
              if (!next) window.setTimeout(() => input.current?.focus(), 0);
            }}
          >
            123
          </button>
        )}
        {actions}
      </div>
      {numeric && onNumericChange && (
        <div id={padId} className="nb-number-search-pad">
          <NumberPad
            value={value}
            onChange={onChange}
            labels={{
              clear: labels.clear,
              backspace: labels.backspace ?? labels.clear,
            }}
          />
          <button
            type="button"
            className="nb-number-search-done"
            onClick={() => onNumericChange(false)}
          >
            {labels.done ?? 'Fertig'}
          </button>
        </div>
      )}
    </div>
  );
}
