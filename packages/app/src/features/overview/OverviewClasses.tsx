import type { EventOverview } from '@nennbox/contracts';
import { AppSection, OccupancyBar } from '@nennbox/ui';

import { classMeta, type EntryFilters } from './overviewModel.js';
import { OverviewStatuses } from './OverviewStatuses.js';
import type { OverviewStatus } from './overviewModel.js';

const valueText = (occupied: number, capacity: number | null): string =>
  capacity === null
    ? `${occupied} belegt, ohne Limit`
    : `${occupied} von ${capacity} belegt`;

/** Occupancy per class with waitlist and fees, and below it the status distribution as one line. */
export function OverviewClasses({
  classes,
  currency,
  statuses,
  workflowStatuses,
  onOpenEntries,
}: {
  classes: EventOverview['classes'];
  currency: string;
  statuses: EventOverview['statuses'];
  workflowStatuses: OverviewStatus[];
  onOpenEntries: (filters: EntryFilters) => void;
}) {
  return (
    <AppSection title="Klassenbelegung">
      <OverviewStatuses
        statuses={statuses}
        workflowStatuses={workflowStatuses}
        onOpenEntries={onOpenEntries}
      />
      {classes.length === 0 ? (
        <p>Für diese Veranstaltung sind noch keine Klassen angelegt.</p>
      ) : (
        classes.map((item) => (
          <div key={item.classId}>
            <OccupancyBar
              label={item.name}
              occupied={item.occupied}
              capacity={item.capacity}
              unlimitedLabel="Ohne Limit"
              fullLabel="Voll"
              valueText={valueText(item.occupied, item.capacity)}
              meta={classMeta(item, currency) || undefined}
              onOpenEntries={() => onOpenEntries({ classId: item.classId })}
            />
          </div>
        ))
      )}
    </AppSection>
  );
}
