import type { EventOverview } from '@nennbox/contracts';
import { AppButton, AppWorkflowPill } from '@nennbox/ui';
import {
  statusRows,
  type EntryFilters,
  type OverviewStatus,
} from './overviewModel.js';
import './overview.css';

/** Entries per status as one compact line; statuses nobody is in are left out. */
export function OverviewStatuses({
  statuses,
  workflowStatuses,
  onOpenEntries,
}: {
  statuses: EventOverview['statuses'];
  workflowStatuses: OverviewStatus[];
  onOpenEntries: (filters: EntryFilters) => void;
}) {
  const rows = statusRows(statuses, workflowStatuses).filter(
    (row) => row.count > 0,
  );
  if (rows.length === 0) return <p>Noch keine Nennungen.</p>;
  return (
    <ul className="nb-overview-statuses" aria-label="Nennungen je Status">
      {rows.map((row) => (
        <li key={row.key}>
          <AppWorkflowPill
            label={row.label}
            color={
              workflowStatuses.find((status) => status.key === row.key)
                ?.color ?? '#64748b'
            }
          />
          <AppButton
            tone="ghost"
            aria-label={`${row.label}: ${row.count} Nennungen öffnen`}
            onClick={() => onOpenEntries({ acceptanceStatus: row.key })}
          >
            {row.count}
          </AppButton>
        </li>
      ))}
    </ul>
  );
}
