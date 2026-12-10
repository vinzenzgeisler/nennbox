import type { ReactNode } from 'react';

export type PhaseBarStep = { key: string; label: string };

/**
 * Where an event stands in its lifecycle: every phase in order, the passed ones marked, the
 * current one announced, and below it the next milestone. Presentation only; the caller
 * decides the phase.
 */
export function PhaseBar({
  label,
  phases,
  current,
  doneLabel,
  milestone,
}: {
  label: string;
  phases: readonly PhaseBarStep[];
  /** Index of the current phase in `phases`. */
  current: number;
  /** Spoken for each passed phase, e.g. "abgeschlossen". */
  doneLabel: string;
  milestone?: ReactNode;
}) {
  return (
    <div className="nb-phasebar">
      <ol className="nb-phasebar-steps" aria-label={label}>
        {phases.map((phase, index) => (
          <li
            key={phase.key}
            aria-current={index === current ? 'step' : undefined}
            className={
              index < current
                ? 'is-done'
                : index === current
                  ? 'is-current'
                  : ''
            }
          >
            <span className="nb-phasebar-label">{phase.label}</span>
            {index < current && (
              <span className="nb-phasebar-sr">{doneLabel}</span>
            )}
          </li>
        ))}
      </ol>
      {milestone && <p className="nb-phasebar-milestone">{milestone}</p>}
    </div>
  );
}
