import type { CSSProperties } from 'react';

type BarStyle = CSSProperties & Record<`--${string}`, string>;

export type MiniBarsDay = { label: string; value: number };

/**
 * A small trend, one bar per day, for "how is it going" at a glance. The bars are decoration:
 * the accessible name carries the figures, so nothing depends on seeing the height.
 */
export function MiniBars({
  label,
  summary,
  days,
}: {
  label: string;
  /** What the bars say in words, e.g. "12 Nennungen in 14 Tagen". */
  summary: string;
  days: readonly MiniBarsDay[];
}) {
  const peak = Math.max(1, ...days.map((day) => day.value));
  return (
    <figure
      className="nb-minibars"
      role="img"
      aria-label={`${label}: ${summary}`}
    >
      <div className="nb-minibars-chart" aria-hidden="true">
        {days.map((day) => {
          const style: BarStyle = {
            '--nb-minibar': `${day.value === 0 ? 0 : Math.max(8, Math.round((day.value / peak) * 100))}%`,
          };
          return (
            <span
              key={day.label}
              className={`nb-minibars-bar${day.value === 0 ? ' is-empty' : ''}`}
              style={style}
              title={`${day.label}: ${day.value}`}
            />
          );
        })}
      </div>
      <figcaption>{summary}</figcaption>
    </figure>
  );
}
