import { WorkbasketOverview } from '../workbasket/WorkbasketOverview.js';
import { useCallback, useEffect } from 'react';
import {
  AppEmptyState,
  AppView,
  AppGrid,
  AppSection,
  AppButton,
} from '@nennbox/ui';
import {
  LoadingNotice,
  NoEventSelected,
  RemoteError,
} from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { OverviewClasses } from './OverviewClasses.js';
import { OverviewMetrics } from './OverviewMetrics.js';
import { OverviewStatuses } from './OverviewStatuses.js';
import { OverviewWarnings } from './OverviewWarnings.js';
import { overviewApi } from './overviewApi.js';
import { totalEntries, type EntryFilters } from './overviewModel.js';

type Props = {
  eventId: string;
  unpublished?: boolean;
  onOpenSettings?: (() => void) | undefined;
  onOpenEntries: (filters: EntryFilters) => void;
  onTotalChange: (total: number) => void;
  onOpenEntry?: (id: string) => void;
};

/** Key figures of the selected event; keyed by event so nothing carries over. */
export function AdminOverview({
  eventId,
  onOpenEntries,
  onTotalChange,
  onOpenEntry,
  unpublished,
  onOpenSettings,
}: Props) {
  return eventId ? (
    <OverviewForEvent
      key={eventId}
      eventId={eventId}
      unpublished={unpublished ?? false}
      onOpenSettings={onOpenSettings}
      onOpenEntries={onOpenEntries}
      onTotalChange={onTotalChange}
      {...(onOpenEntry ? { onOpenEntry } : {})}
    />
  ) : (
    <NoEventSelected appDesign />
  );
}

function OverviewForEvent({
  eventId,
  onOpenEntries,
  onTotalChange,
  onOpenEntry,
  unpublished,
  onOpenSettings,
}: Props) {
  const load = useCallback(
    (signal: AbortSignal) => overviewApi.load(eventId, signal),
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  const total =
    state.status === 'ready' ? totalEntries(state.data.statuses) : null;
  useEffect(() => {
    if (total !== null) onTotalChange(total);
  }, [total, onTotalChange]);
  if (state.status === 'loading')
    return <LoadingNotice subject="Die Übersicht" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Übersicht"
        kind={state.kind}
        onRetry={reload}
      />
    );
  const overview = state.data;
  const hasContent = totalEntries(overview.statuses) > 0;
  return (
    <AppView>
      {unpublished && onOpenSettings && (
        <AppSection
          title="Vor der Veröffentlichung"
          description="Richte deine Veranstaltung in den Einstellungen fertig ein."
        >
          <ul>
            <li>Eckdaten, Klassen und Gebühren prüfen</li>
            <li>Nennformular, Unterlagen und Nennungsablauf prüfen</li>
            <li>Zahlungsarten und E-Mail-Vorlagen prüfen</li>
          </ul>
          <AppButton onClick={onOpenSettings}>
            Veranstaltung in den Einstellungen vorbereiten
          </AppButton>
        </AppSection>
      )}
      {onOpenEntry && (
        <WorkbasketOverview
          eventId={eventId}
          onOpenEntry={onOpenEntry}
          onOpenClass={(classId) => onOpenEntries({ classId })}
        />
      )}
      {!hasContent && (
        <AppEmptyState
          title="Noch keine Nennungen"
          description="Sobald die ersten Nennungen eingehen, erscheinen hier Kennzahlen, Belegung und Hinweise."
        />
      )}
      <OverviewWarnings
        eventId={eventId}
        warnings={overview.warnings}
        onOpenEntries={onOpenEntries}
      />
      <OverviewMetrics overview={overview} onOpenEntries={onOpenEntries} />
      <AppGrid columns="two">
        <OverviewStatuses
          statuses={overview.statuses}
          workflowStatuses={overview.workflowStatuses}
          onOpenEntries={onOpenEntries}
        />
        <OverviewClasses
          classes={overview.classes}
          onOpenEntries={onOpenEntries}
        />
      </AppGrid>
    </AppView>
  );
}
