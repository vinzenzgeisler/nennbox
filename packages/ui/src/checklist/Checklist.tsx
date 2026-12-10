import type { ReactNode } from 'react';

export type ChecklistItem = { key: string; label: ReactNode; done: boolean };

/** A list of things to do with their state spoken, not only drawn, and the progress as text. */
export function Checklist({
  label,
  items,
  doneText,
  openText,
  progressText,
}: {
  label: string;
  items: readonly ChecklistItem[];
  doneText: string;
  openText: string;
  /** e.g. "3 von 4 erledigt". */
  progressText: string;
}) {
  const done = items.filter((item) => item.done).length;
  return (
    <div className="nb-checklist">
      <p className="nb-checklist-progress">
        <span
          className="nb-checklist-meter"
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={done}
          aria-valuetext={progressText}
          style={
            {
              '--nb-checklist': `${items.length ? Math.round((done / items.length) * 100) : 0}%`,
            } as CSSVars
          }
        />
        <span>{progressText}</span>
      </p>
      <ul aria-label={label}>
        {items.map((item) => (
          <li key={item.key} className={item.done ? 'is-done' : ''}>
            <span className="nb-checklist-mark" aria-hidden="true">
              {item.done ? '✓' : ''}
            </span>
            <span>{item.label}</span>
            <span className="nb-checklist-state">
              {item.done ? doneText : openText}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type CSSVars = React.CSSProperties & Record<`--${string}`, string>;
