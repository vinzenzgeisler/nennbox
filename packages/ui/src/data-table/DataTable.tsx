import React from 'react';

export function DataTable({
  headers,
  children,
  compact = false,
  header,
  className = '',
  headerCellClassNames,
  headerCellPriorities,
  headerCells,
}: {
  headers: string[];
  children: React.ReactNode;
  compact?: boolean;
  header?: React.ReactNode;
  className?: string;
  headerCellClassNames?: Array<string | undefined>;
  headerCellPriorities?: Array<number | undefined>;
  /** Replaces the text of a header cell, e.g. with a select-all checkbox; `headers[i]` stays its key. */
  headerCells?: Array<React.ReactNode | undefined>;
}) {
  return (
    <div className={`nb-table-scroll ${className}`}>
      <table className={`nb-table ${compact ? 'nb-table-compact' : ''}`}>
        <thead>
          {header ?? (
            <tr>
              {headers.map((h, index) => (
                <th
                  key={h}
                  className={headerCellClassNames?.[index]}
                  data-priority={headerCellPriorities?.[index]}
                  scope="col"
                >
                  {headerCells?.[index] ?? h}
                </th>
              ))}
            </tr>
          )}
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
