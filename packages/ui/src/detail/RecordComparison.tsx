import type { ReactNode } from 'react';

export type ComparisonField = {
  key: string;
  label: string;
  values: readonly [string, string];
};
/** Two aligned records on desktop; complete records stacked on a phone. */
export function RecordComparison({
  headers,
  fields,
  summaries,
  differentLabel,
}: {
  headers: readonly [ReactNode, ReactNode];
  fields: readonly ComparisonField[];
  summaries: readonly [ReactNode, ReactNode];
  differentLabel: string;
}) {
  return (
    <div className="nb-record-comparison">
      {headers.map((header, index) => (
        <section key={index} className="nb-record-comparison-column">
          <div className="nb-record-comparison-header">{header}</div>
          <dl>
            {fields.map((field) => {
              const different = field.values[0] !== field.values[1];
              return (
                <div
                  key={field.key}
                  className="nb-record-comparison-field"
                  data-different={different || undefined}
                >
                  <dt>
                    {field.label}
                    {different && (
                      <span className="nb-record-comparison-marker">
                        {differentLabel}
                      </span>
                    )}
                  </dt>
                  <dd>{field.values[index] || '—'}</dd>
                </div>
              );
            })}
          </dl>
          <div className="nb-record-comparison-summary">{summaries[index]}</div>
        </section>
      ))}
    </div>
  );
}
