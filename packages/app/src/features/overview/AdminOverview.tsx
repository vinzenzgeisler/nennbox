import { OverviewGreeting } from './OverviewGreeting.js';
import { CompactOverviewAnalysis } from './CompactOverviewAnalysis.js';
import {
  OverviewFollowups,
  useOverviewFollowups,
} from './OverviewFollowups.js';
import { WorkbasketOverview } from '../workbasket/WorkbasketOverview.js';
import { useCallback, useContext, useEffect } from 'react';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import {
  AppButton,
  AppEmptyState,
  AppView,
  useCompactTouch,
} from '@nennbox/ui';
import {
  LoadingNotice,
  NoEventSelected,
  RemoteError,
} from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { OverviewClasses } from './OverviewClasses.js';
import { OverviewFigures } from './OverviewFigures.js';
import { OverviewPhase } from './OverviewPhase.js';
import { OverviewUnverified } from './OverviewUnverified.js';
import { overviewApi } from './overviewApi.js';
import { totalEntries, type EntryFilters } from './overviewModel.js';

type Props = {
  name?: string | undefined;
  eventId: string;
  onOpenPayments?: (() => void) | undefined;
  onOpenTickets?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
  onOpenEntries: (filters: EntryFilters) => void;
  onTotalChange: (total: number) => void;
  onOpenEntry?: (id: string) => void;
};

/**
 * The overview answers three questions in a fixed order: where do we stand (phase), what is
 * to do today (the workbasket, one list), how is it going (figures of the phase, classes).
 * Keyed by event so nothing carries over.
 */
export function AdminOverview({
  name,
  eventId,
  onOpenEntries,
  onTotalChange,
  onOpenEntry,
  onOpenSettings,
  onOpenPayments,
  onOpenTickets,
}: Props) {
  const compact = useCompactTouch();
  const { event } = useContext(MobileShellContext);
  return (
    <>
      {compact ? (
        <AppView>
          <div className="nb-app-inline">
            <OverviewGreeting name={name} line />
            <AppButton tone="ghost" onClick={event?.open}>
              {event?.name ?? 'Veranstaltung wählen'}
            </AppButton>
          </div>
        </AppView>
      ) : (
        <OverviewGreeting name={name} />
      )}
      {eventId ? (
        <OverviewForEvent
          key={eventId}
          eventId={eventId}
          onOpenPayments={onOpenPayments}
          onOpenTickets={onOpenTickets}
          onOpenSettings={onOpenSettings}
          onOpenEntries={onOpenEntries}
          onTotalChange={onTotalChange}
          {...(onOpenEntry ? { onOpenEntry } : {})}
        />
      ) : (
        <NoEventSelected appDesign />
      )}
    </>
  );
}

function OverviewForEvent({
  eventId,
  onOpenEntries,
  onTotalChange,
  onOpenEntry,
  onOpenSettings,
  onOpenPayments,
  onOpenTickets,
}: Props) {
  const compact = useCompactTouch();
  const load = useCallback(
    (signal: AbortSignal) => overviewApi.load(eventId, signal),
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  const followups = useOverviewFollowups(eventId, compact);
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
  const preparing = overview.phase.key === 'preparation';
  const workbasket = onOpenEntry && (
    <WorkbasketOverview
      eventId={eventId}
      onOpenEntry={onOpenEntry}
      onOpenClass={(classId) => onOpenEntries({ classId })}
      onOpenList={onOpenEntries}
      followupsPending={compact && followups.state.status === 'loading'}
      followups={
        compact ? (
          <OverviewFollowups
            followups={followups}
            onOpenPayments={onOpenPayments}
            onOpenTickets={onOpenTickets}
          />
        ) : undefined
      }
    />
  );
  if (compact)
    return (
      <AppView>
        <CompactOverviewAnalysis
          overview={overview}
          eventId={eventId}
          onOpenEntries={onOpenEntries}
          onOpenSettings={onOpenSettings}
        >
          {workbasket}
        </CompactOverviewAnalysis>
      </AppView>
    );
  return (
    <AppView>
      {!compact && <OverviewPhase phase={overview.phase} />}
      {workbasket}
      {!compact && (
        <OverviewFigures
          overview={overview}
          eventId={eventId}
          onOpenEntries={onOpenEntries}
          onOpenSettings={onOpenSettings}
        />
      )}
      {!compact && (
        <OverviewUnverified
          eventId={eventId}
          warnings={overview.warnings}
          onOpenEntries={onOpenEntries}
        />
      )}
      {!compact && !hasContent && !preparing && (
        <AppEmptyState
          title="Noch keine Nennungen"
          description="Sobald die ersten Nennungen eingehen, erscheinen hier Kennzahlen, Belegung und Hinweise."
        />
      )}
      {!compact && (hasContent || overview.classes.length > 0) && (
        <OverviewClasses
          classes={overview.classes}
          currency={overview.money.currency}
          statuses={overview.statuses}
          workflowStatuses={overview.workflowStatuses}
          onOpenEntries={onOpenEntries}
        />
      )}
    </AppView>
  );
}
