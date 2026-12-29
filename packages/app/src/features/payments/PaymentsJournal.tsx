import { useCallback, useState } from 'react';
import {
  AppButton,
  AppEmptyState,
  AppNotice,
  AppTable,
  AppView,
  Pagination,
  useCompactTouch,
} from '@nennbox/ui';
import { formatDay, formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import {
  downloadFile,
  journalCsvPath,
  paymentsApi,
  receiptPath,
  type JournalParams,
} from './paymentsApi.js';
import {
  JournalFilterFields,
  type JournalFilterState,
} from './JournalFilters.js';
import { MobileJournalFilters, MobileJournalList } from './MobileJournal.js';
import { kindLabel, methodLabel } from './paymentsModel.js';
import './payments.css';
import './payments-mobile.css';

const PAGE = 50;

/** Kassenbuch: every receipt, refund and correction of the event, newest first. */
export function PaymentsJournal({ eventId }: { eventId: string }) {
  const isAdmin = useSessionPermission('role:admin');
  const compact = useCompactTouch();
  const [fields, setFields] = useState<JournalFilterState>({
    from: '',
    to: '',
    method: '',
    kind: '',
  });
  const [page, setPage] = useState(1);
  const [exportFailed, setExportFailed] = useState(false);
  const filters = {
    from: fields.from || undefined,
    to: fields.to || undefined,
    method: fields.method || undefined,
    kind: fields.kind || undefined,
  };
  const params: JournalParams = {
    ...filters,
    limit: PAGE,
    offset: (page - 1) * PAGE,
  };
  const key = JSON.stringify(params);
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.journal(eventId, params, signal),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventId, key],
  );
  const { state, reload } = useRemoteResource(load);
  const change = (patch: Partial<JournalFilterState>) => {
    setFields((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const exportCsv = () =>
    void downloadFile(journalCsvPath(eventId, params), 'buchungen.csv').then(
      (ok) => setExportFailed(!ok),
    );
  const data =
    state.status === 'ready' || state.status === 'error'
      ? (state.data ?? null)
      : null;
  return (
    <AppView className={compact ? 'nb-mobile-area' : undefined}>
      {compact ? (
        <MobileJournalFilters
          value={fields}
          total={data?.total ?? null}
          onChange={change}
          onExport={isAdmin ? exportCsv : undefined}
        />
      ) : (
        <div className="nb-pay-toolbar" role="search">
          <JournalFilterFields value={fields} onChange={change} />
          {isAdmin && (
            <AppButton onClick={exportCsv}>CSV exportieren</AppButton>
          )}
        </div>
      )}
      {exportFailed && (
        <AppNotice tone="error">Der Export ist fehlgeschlagen.</AppNotice>
      )}
      {state.status === 'loading' && <LoadingNotice subject="Die Buchungen" />}
      {state.status === 'error' && (
        <RemoteError
          appDesign
          subject="Die Buchungen"
          kind={state.kind}
          onRetry={reload}
        />
      )}
      {data && data.items.length === 0 && (
        <AppEmptyState
          title="Keine Buchungen"
          description="Buchungen erscheinen nach der ersten Zahlung. Prüfe bei Bedarf deine Filter."
          action={
            <AppButton
              tone="secondary"
              onClick={() => {
                setFields({ from: '', to: '', method: '', kind: '' });
                setPage(1);
              }}
            >
              Filter zurücksetzen
            </AppButton>
          }
        />
      )}
      {data && data.items.length > 0 && (
        <>
          <p>
            Eingänge {formatMoney(data.sums.receivedCents)}, Erstattungen{' '}
            {formatMoney(data.sums.refundedCents)}, Korrekturen{' '}
            {formatMoney(data.sums.correctedCents)}, Saldo{' '}
            {formatMoney(data.sums.netCents)}
          </p>
          {compact ? (
            <MobileJournalList items={data.items} />
          ) : (
            <AppTable
              headers={[
                'Datum',
                'Art',
                'Zahlungsart',
                'Betrag',
                'Verwendungszweck und Zahler',
                'Erfasst von',
                'Beleg',
              ]}
            >
              {data.items.map((row) => (
                <tr key={row.id}>
                  <td>{formatDay(row.occurredAt)}</td>
                  <td>{kindLabel[row.kind]}</td>
                  <td>{methodLabel[row.method]}</td>
                  <td className="nb-pay-money">
                    {formatMoney(row.amountCents, row.currency)}
                  </td>
                  <td>
                    {row.paymentReference}
                    <span className="nb-pay-sub">
                      {row.payerName}
                      {row.reason ? ` · ${row.reason}` : ''}
                    </span>
                  </td>
                  <td>{row.actor}</td>
                  <td>
                    {row.kind !== 'correction' && (
                      <AppButton
                        tone="ghost"
                        className="nb-pay-link"
                        aria-label={`Beleg zu ${row.paymentReference} öffnen`}
                        onClick={() =>
                          void downloadFile(
                            receiptPath(row.id),
                            `beleg-${row.id}.pdf`,
                            true,
                          )
                        }
                      >
                        PDF
                      </AppButton>
                    )}
                  </td>
                </tr>
              ))}
            </AppTable>
          )}
          <Pagination
            page={page}
            pageCount={Math.max(1, Math.ceil(data.total / PAGE))}
            previousLabel="Zurück"
            nextLabel="Weiter"
            pageLabel={(current, count) => `Seite ${current} von ${count}`}
            onPageChange={setPage}
          />
        </>
      )}
    </AppView>
  );
}
