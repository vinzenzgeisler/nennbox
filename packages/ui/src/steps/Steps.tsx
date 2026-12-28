import React, { useEffect, useRef } from 'react';
import { Signet } from '../brand/Signet.js';

export function Steps({
  steps,
  current,
  label,
  completedLabel,
  variant = 'default',
  compactLabel,
  progressLabel,
}: {
  steps: string[];
  current: number;
  label: string;
  completedLabel: string;
  variant?: 'default' | 'registration' | 'progress';
  compactLabel?: string;
  progressLabel?: string;
}) {
  const active = useRef<HTMLLIElement>(null);
  const names = steps.join('\n');
  useEffect(() => {
    if (variant !== 'progress') return;
    const item = active.current;
    const list = item?.parentElement;
    if (!item || !list) return;
    list.scrollTo?.({
      left:
        item.offsetLeft -
        list.offsetLeft -
        (list.clientWidth - item.clientWidth) / 2,
      behavior: 'instant',
    });
  }, [current, names, variant]);
  const list = (
    <ol
      className={
        variant === 'progress'
          ? undefined
          : `nb-steps${variant === 'registration' ? ' is-registration' : ''}`
      }
      aria-label={variant === 'progress' ? undefined : label}
    >
      {compactLabel && variant !== 'progress' && (
        <li className="nb-steps-compact-label">{compactLabel}</li>
      )}
      {steps.map((step, i) => (
        <li
          key={step}
          ref={i === current ? active : undefined}
          aria-current={i === current ? 'step' : undefined}
          className={i < current ? 'is-done' : undefined}
        >
          {variant === 'progress' ? (
            <>
              {i < current && <span aria-label={completedLabel}>✓ </span>}
              {step}
            </>
          ) : variant === 'registration' ? (
            <>
              <span className="nb-step-registration-mark" aria-hidden="true">
                {i < current ? '✓' : String(i + 1).padStart(2, '0')}
              </span>
              <span>{step}</span>
            </>
          ) : (
            <>
              <span className="nb-step-mark">
                <Signet className="nb-step-signet" />
                {i < current && (
                  <span className="nb-step-check" aria-label={completedLabel}>
                    ✓
                  </span>
                )}
              </span>
              <span>{step}</span>
            </>
          )}
        </li>
      ))}
    </ol>
  );
  return variant === 'progress' ? (
    <nav className="registration-progress" aria-label={label}>
      {list}
      <progress
        max={steps.length}
        value={current + 1}
        aria-label={progressLabel ?? label}
      />
    </nav>
  ) : (
    list
  );
}
