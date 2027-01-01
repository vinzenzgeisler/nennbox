import React, { useRef } from 'react';
import { Icon } from '../icon/Icon.js';

/**
 * Pinned text search of a phone list (the number pad variant is
 * NumberPadSearch). Trailing controls such as the filter button go in `actions`.
 */
export function MobileSearch({
  value,
  onChange,
  label,
  placeholder,
  clearLabel,
  actions,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  clearLabel: string;
  actions?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="nb-number-search">
      <div className="nb-number-search-bar" role="search">
        <label className="nb-number-search-field">
          <Icon name="search" />
          <span className="nb-visually-hidden">{label}</span>
          <input
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={120}
            placeholder={placeholder}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          {value && (
            <button
              type="button"
              className="nb-number-search-clear"
              aria-label={clearLabel}
              onClick={() => {
                onChange('');
                input.current?.focus();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 7l10 10M17 7L7 17" />
              </svg>
            </button>
          )}
        </label>
        {actions}
      </div>
    </div>
  );
}
