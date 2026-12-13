import { useCallback } from 'react';
import {
  AppButton,
  AppNotice,
  AppSection,
  AppTable,
  AppView,
  Metric,
  MetricGrid,
  useCompactTouch,
} from '@nennbox/ui';
import type { PaymentOverview } from '@nennbox/contracts';
import { formatDay, formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import {
  useRemoteResource,
  type RemoteState,
} from '../remote/useRemoteResource.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { paymentsApi } from './paymentsApi.js';
import { groupMethodLabel } from './paymentsModel.js';
import './payments.css';
import './payments-mobile.css';
import {
  MobilePaymentsOverview,
  type OverviewTarget,
} from './MobilePaymentsOverview.js';

export type PaymentsOverviewResource = {
  state: RemoteState<PaymentOverview>;
  reload: () => void;
};

type Props = {
  eventId: string;
  onOpen: (section: OverviewTarget, filter?: 'overdue') => void;
  resource?: PaymentsOverviewResource | undefined;
};

/** Soll, Ist, Offen and what needs attention in one event's payments. */
export function PaymentsOverview(props: Props) {
  if (props.resource)
    return (
      <OverviewResourceContent
        resource={props.resource}
        onOpen={props.onOpen}
      />
    );
  return <PaymentsOverviewLoader {...props} />;
}

function PaymentsOverviewLoader({ eventId, onOpen }: Props) {
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.overview(eventId, signal),
    [eventId],
  );
  const resource = useRemoteResource(load);
  return <OverviewResourceContent resource={resource} onOpen={onOpen} />;
}

function OverviewResourceContent({
  resource,
  onOpen,
}: {
  resource: PaymentsOverviewResource;
  onOpen: Props['onOpen'];
}) {
  const { state, reload } = resource;
  if (state.status === 'loading')
    return <LoadingNotice subject="Der Zahlungsüberblick" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Der Zahlungsüberblick"
        kind={state.kind}
        onRetry={reload}
      />
    );
  return <OverviewContent data={state.data} onOpen={onOpen} />;
}

function OverviewContent({
  data,
  onOpen,
}: {
  data: PaymentOverview;
  onOpen: Props['onOpen'];
}) {
  const canBook = useSessionPermission('payment:write');
  const compact = useCompactTouch();
  const { totals, attention, currency } = data;
  const money = (cents: number) => formatMoney(cents, currency);
  const notices: Array<{
    key: string;
    text: string;
    action: () => void;
    cta: string;
  }> = [];
  if (attention.failedRefunds)
    notices.push({
      key: 'failed',
      text: `${attention.failedRefunds} Erstattung(en) sind fehlgeschlagen.`,
      action: () => onOpen('refunds'),
      cta: 'Erstattungen öffnen',
    });
  if (attention.overdueInvoices)
    notices.push({
      key: 'overdue',
      text: `${attention.overdueInvoices} Rechnung(en) sind überfällig.`,
      action: () => onOpen('receivables', 'overdue'),
      cta: 'Überfällige anzeigen',
    });
  if (attention.expiredCheckouts)
    notices.push({
      key: 'expired',
      text: `${attention.expiredCheckouts} Online-Zahlung(en) sind abgelaufen, ohne bezahlt zu sein.`,
      action: () => onOpen('receivables'),
      cta: 'Offene Posten öffnen',
    });
  if (attention.pendingCheckouts)
    notices.push({
      key: 'pending',
      text: `${attention.pendingCheckouts} Online-Zahlung(en) laufen gerade.`,
      action: () => onOpen('receivables'),
      cta: 'Offene Posten öffnen',
    });
  // The statement is for people who may book payments; others would land on an empty panel.
  if (attention.unassignedBankLines && canBook)
    notices.push({
      key: 'bank',
      text: `${attention.unassignedBankLines} Zahlungseingänge aus dem Kontoauszug sind noch nicht gebucht.`,
      action: () => onOpen('bank'),
      cta: 'Kontoauszug öffnen',
    });
  const peak = Math.max(1, ...data.inflow.map((day) => day.cents));
  if (compact)
    return (
      <MobilePaymentsOverview data={data} canBook={canBook} onOpen={onOpen} />
    );
  return (
    <AppView>
      <MetricGrid label="Kennzahlen der Zahlungen">
        <Metric label="Soll (fakturiert)" value={money(totals.invoicedCents)} />
        <Metric label="Ist (eingegangen)" value={money(totals.receivedCents)} />
        <Metric
          label="Offen"
          value={money(totals.openCents)}
          detail={`${totals.openCount} Rechnung(en)`}
          tone={totals.openCents > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Davon überfällig"
          value={money(totals.overdueCents)}
          detail={`${totals.overdueCount} Rechnung(en)`}
          tone={totals.overdueCount > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Erstattungen offen"
          value={money(totals.refundsOpenCents)}
          detail={`${totals.refundsOpenCount} Auftrag/Aufträge`}
          tone={totals.refundsOpenCount > 0 ? 'attention' : 'default'}
        />
      </MetricGrid>
      {notices.length > 0 && (
        <AppSection title="Hier klemmt etwas">
          {notices.map((notice) => (
            <AppNotice key={notice.key}>
              <span>{notice.text}</span>
              <AppButton
                tone="ghost"
                className="nb-pay-link"
                onClick={notice.action}
              >
                {notice.cta}
              </AppButton>
            </AppNotice>
          ))}
        </AppSection>
      )}
      <AppSection
        title="Nach Zahlungsart"
        description="Eingegangene Zahlungen, abzüglich Erstattungen."
      >
        {data.byMethod.length === 0 ? (
          <p>Noch keine Zahlungen eingegangen.</p>
        ) : (
          <AppTable headers={['Zahlungsart', 'Zahlungen', 'Betrag']}>
            {data.byMethod.map((row) => (
              <tr key={row.method}>
                <td>{groupMethodLabel[row.method]}</td>
                <td>{row.count}</td>
                <td>{money(row.cents)}</td>
              </tr>
            ))}
          </AppTable>
        )}
      </AppSection>
      <AppSection
        title="Zahlungseingang"
        description="Pro Tag, zuletzt eingegangene zuerst."
      >
        {data.inflow.length === 0 ? (
          <p>Noch keine Zahlungen eingegangen.</p>
        ) : (
          <ul className="nb-pay-inflow" aria-label="Zahlungseingang pro Tag">
            {data.inflow.map((day) => (
              <li key={day.date}>
                <span>{formatDay(day.date)}</span>
                <span
                  className="nb-pay-bar"
                  aria-hidden="true"
                  style={
                    {
                      '--nb-pay-share': `${Math.max(2, Math.round((Math.abs(day.cents) / peak) * 100))}%`,
                    } as React.CSSProperties
                  }
                />
                <strong>{money(day.cents)}</strong>
              </li>
            ))}
          </ul>
        )}
      </AppSection>
    </AppView>
  );
}
