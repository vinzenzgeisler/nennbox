import { useCallback, useState } from 'react';
import { AppButton, AppSection, AppView, useCompactTouch } from '@nennbox/ui';
import { MobileCashSessions } from './MobileCashSessions.js';
import { formatDay } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { cashApi, type CashSession } from './cashApi.js';
import { paymentsApi } from './paymentsApi.js';
import { CashReport } from './CashReport.js';

export function CashReports({ eventId }: { eventId: string }) {
  const compact = useCompactTouch();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [reports, overview] = await Promise.all([
        cashApi.reports(eventId, signal),
        paymentsApi.overview(eventId, signal),
      ]);
      return { ...reports, currency: overview.currency };
    },
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  const [selected, setSelected] = useState<CashSession>();
  if (state.status === 'loading')
    return <LoadingNotice subject="Die Kassenabschlüsse" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Kassenabschlüsse"
        kind={state.kind}
        onRetry={reload}
      />
    );
  const sessions = state.data.sessions.filter((session) => session.closedAt);
  return (
    <AppView className={compact ? 'nb-pay-form' : undefined}>
      <AppSection
        title="Kassenabschlüsse der Veranstaltung"
        description="Alle Kassen, einschließlich anonymisierter Abschlüsse"
      >
        {sessions.length === 0 ? (
          <p>Noch keine Kassenabschlüsse.</p>
        ) : compact ? (
          <MobileCashSessions
            sessions={sessions}
            currency={state.data.currency}
            listLabel="Kassenabschlüsse"
            openLabel={(session) =>
              `${session.label} · ${formatDay(session.closedAt!)}`
            }
            onOpen={setSelected}
          />
        ) : (
          <ul className="nb-cash-results" aria-label="Kassenabschlüsse">
            {sessions.map((session) => (
              <li key={session.id}>
                <AppButton onClick={() => setSelected(session)}>
                  {session.label} · {formatDay(session.closedAt!)}
                </AppButton>
              </li>
            ))}
          </ul>
        )}
        {selected && (
          <CashReport
            eventId={eventId}
            session={selected}
            currency={state.data.currency}
            closing={false}
            busy={false}
            error={undefined}
            onClose={() => setSelected(undefined)}
            onConfirm={() => {}}
          />
        )}
      </AppSection>
    </AppView>
  );
}
