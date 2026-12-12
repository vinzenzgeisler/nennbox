import { useCallback, useState } from 'react';
import {
  AppButton,
  BottomSheet,
  FilterChips,
  SheetOptions,
  TabList,
  useCompactTouch,
} from '@nennbox/ui';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { NoEventSelected } from '../remote/RemoteNotice.js';
import { PaymentsJournal } from './PaymentsJournal.js';
import { PaymentsOverview } from './PaymentsOverview.js';
import { PaymentsTiming } from './PaymentsTiming.js';
import { PaymentsReceivables } from './PaymentsReceivables.js';
import { PaymentsRefunds } from './PaymentsRefunds.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { paymentsApi } from './paymentsApi.js';
import { cashApi } from './cashApi.js';
import { CashReports } from './CashReports.js';
import { CashStation } from './CashStation.js';
import { BankStatements } from './BankStatements.js';
import './payments.css';
import './payments-mobile.css';

export type PaymentsSection =
  | 'overview'
  | 'receivables'
  | 'journal'
  | 'refunds'
  | 'bank'
  | 'timing'
  | 'cashReports';
const sections: Array<{ id: PaymentsSection; label: string }> = [
  { id: 'overview', label: 'Überblick' },
  { id: 'receivables', label: 'Offene Posten' },
  { id: 'journal', label: 'Buchungen' },
  { id: 'refunds', label: 'Erstattungen' },
];
const bankTab = { id: 'bank' as const, label: 'Kontoauszug' };
const timingTab = { id: 'timing' as const, label: 'Fristen und Erinnerungen' };

/**
 * The treasurer's area, with an onsite cash station in event mode.
 * Existing open sessions remain reachable for closure after onsite payments are disabled.
 */
export function AdminPayments({ eventId }: { eventId: string }) {
  const canWrite = useSessionPermission('payment:write');
  if (canWrite && eventId)
    return <CashEnabledPayments key={eventId} eventId={eventId} />;
  return <PaymentsNavigation eventId={eventId} />;
}

function CashEnabledPayments({ eventId }: { eventId: string }) {
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.overview(eventId, signal),
    [eventId],
  );
  const { state } = useRemoteResource(load);
  const loadSessions = useCallback(
    (signal: AbortSignal) => cashApi.sessions(eventId, signal),
    [eventId],
  );
  const { state: ownSessions } = useRemoteResource(loadSessions);
  const [eventMode, setEventMode] = useState(false);
  const enabled = state.status === 'ready' && state.data.activeMethods.onsite;
  // Reconciliation needs bank transfer as an active payment method, but statement lines that are
  // already imported stay reachable after transfer was switched off: assigning and ignoring go on.
  const transferActive =
    state.status === 'ready' && state.data.activeMethods.transfer;
  const bankEnabled =
    transferActive ||
    (state.status === 'ready' &&
      (state.data.attention?.unassignedBankLines ?? 0) > 0);
  const reachable =
    enabled ||
    (ownSessions.status === 'ready' &&
      ownSessions.data.sessions.some((session) => !session.closedAt));
  return (
    <div className="nb-pay-nav">
      {reachable && (
        <AppButton
          aria-pressed={eventMode}
          onClick={() => setEventMode(!eventMode)}
        >
          {eventMode ? 'Zur Zahlungsverwaltung' : 'Veranstaltungsmodus: Kasse'}
        </AppButton>
      )}
      {reachable && eventMode && state.status === 'ready' ? (
        <CashStation
          eventId={eventId}
          currency={state.data.currency}
          bookingEnabled={enabled}
        />
      ) : (
        <PaymentsNavigation
          eventId={eventId}
          bankEnabled={bankEnabled}
          importEnabled={transferActive}
        />
      )}
    </div>
  );
}

function PaymentsNavigation({
  eventId,
  bankEnabled = false,
  importEnabled = false,
}: {
  eventId: string;
  bankEnabled?: boolean;
  importEnabled?: boolean;
}) {
  const [section, setSection] = useState<PaymentsSection>('overview');
  const compact = useCompactTouch();
  const [chooser, setChooser] = useState(false);
  const canConfigure = useSessionPermission('event:write');
  const canRefund = useSessionPermission('payment:refund');
  const admin = useSessionPermission('role:admin');
  const [filter, setFilter] = useState<'overdue' | undefined>();
  if (!eventId) return <NoEventSelected appDesign />;
  const tabs = [
    ...sections,
    ...(bankEnabled ? [bankTab] : []),
    ...(canRefund || admin
      ? [{ id: 'cashReports' as const, label: 'Kassenabschlüsse' }]
      : []),
    ...(canConfigure ? [timingTab] : []),
  ];
  const choose = (id: string) => {
    setFilter(undefined);
    setSection(id as PaymentsSection);
  };
  return (
    <div className="nb-pay-nav">
      {compact ? (
        <>
          <FilterChips
            label="Bereich der Zahlungen"
            chips={[
              {
                id: 'section',
                label: `Bereich: ${tabs.find((tab) => tab.id === section)?.label ?? ''}`,
                haspopup: true,
                onPress: () => setChooser(true),
              },
            ]}
          />
          <BottomSheet
            open={chooser}
            title="Bereich der Zahlungen"
            closeLabel="Schließen"
            onClose={() => setChooser(false)}
          >
            <SheetOptions
              label="Bereiche der Zahlungen"
              value={section}
              options={tabs.map((tab) => ({ key: tab.id, label: tab.label }))}
              onChoose={(id) => {
                choose(id);
                setChooser(false);
              }}
            />
          </BottomSheet>
        </>
      ) : (
        <TabList
          label="Bereiche der Zahlungen"
          tabs={tabs}
          selected={section}
          onChange={choose}
        />
      )}
      <div
        {...(compact
          ? {}
          : {
              role: 'tabpanel',
              id: `${section}-panel`,
              'aria-labelledby': `${section}-tab`,
            })}
        key={`${eventId}:${section}:${filter ?? ''}`}
      >
        {section === 'cashReports' && (canRefund || admin) && (
          <CashReports eventId={eventId} />
        )}
        {section === 'overview' && (
          <PaymentsOverview
            eventId={eventId}
            onOpen={(next, nextFilter) => {
              setFilter(nextFilter);
              setSection(next);
            }}
          />
        )}
        {section === 'receivables' && (
          <PaymentsReceivables eventId={eventId} initialFilter={filter} />
        )}
        {section === 'journal' && <PaymentsJournal eventId={eventId} />}
        {section === 'refunds' && <PaymentsRefunds eventId={eventId} />}
        {section === 'bank' && bankEnabled && (
          <BankStatements eventId={eventId} importEnabled={importEnabled} />
        )}
        {section === 'timing' && canConfigure && (
          <PaymentsTiming eventId={eventId} />
        )}
      </div>
    </div>
  );
}
