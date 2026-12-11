import React from 'react';

export type SheetOption = {
  key: string;
  label: string;
  count?: number | undefined;
  disabled?: boolean | undefined;
  tone?: 'offen' | 'vor' | 'zu' | 'neg' | 'ab' | undefined;
};

/**
 * Large touch targets inside a BottomSheet. "choose" is a single choice with a
 * visible tick (radio semantics); "action" is a plain list of commands.
 */
export function SheetOptions({
  label,
  options,
  value,
  onChoose,
  mode = 'choose',
}: {
  label: string;
  options: readonly SheetOption[];
  value?: string;
  onChoose: (key: string) => void;
  mode?: 'choose' | 'action';
}) {
  const choose = mode === 'choose';
  return (
    <div
      className="nb-sheet-options"
      role={choose ? 'radiogroup' : 'group'}
      aria-label={label}
    >
      {options.map((option) => {
        const checked = choose && option.key === value;
        return (
          <button
            type="button"
            key={option.key}
            className="nb-sheet-option"
            disabled={option.disabled}
            {...(choose ? { role: 'radio', 'aria-checked': checked } : {})}
            {...(checked ? { 'data-autofocus': true } : {})}
            onClick={() => onChoose(option.key)}
          >
            {option.tone && (
              <i
                className="nb-mrow-dot"
                data-tone={option.tone}
                aria-hidden="true"
              />
            )}
            <span className="nb-sheet-option-label">{option.label}</span>
            {option.count !== undefined && (
              <span className="nb-sheet-option-count">{option.count}</span>
            )}
            {checked && (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12l4.5 4.5L19 7" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
