import { useCallback, useState } from 'react';
import {
  AppButton,
  AppEmptyState,
  AppNotice,
  AppSelect,
  AppTable,
  AppTextInput,
  AppView,
  Pagination,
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
import { kindLabel, methodLabel } from './paymentsModel.js';
import './payments.css';

const PAGE = 50;

/** Kassenbuch: every receipt, refund and correction of the event, newest first. */
export function PaymentsJournal({ eventId }: { eventId: string }) {
  const isAdmin = useSessionPermission('role:admin');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [method, setMethod] = useState('');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [exportFailed, setExportFailed] = useState(false);
  const filters = {
    from: from || undefined,
    to: to || undefined,
    method: method || undefined,
    kind: kind || undefined,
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
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };
  const data = state.status === 'ready' ? state.data : null;
  return (
    <AppView>
      <div className="nb-pay-toolbar" role="search">
        <AppTextInput
          label="Von"
          type="date"
          value={from}
          onChange={(e) => change(setFrom)(e.target.value)}
        />
        <AppTextInput
          label="Bis"
          type="date"
          value={to}
          onChange={(e) => change(setTo)(e.target.value)}
        />
        <AppSelect
          label="Zahlungsart"
          value={method}
          onChange={(e) => change(setMethod)(e.target.value)}
        >
          <option value="">Alle</option>
          <option value="transfer">Überweisung</option>
          <option value="online">Online</option>
          <option value="cash">Bar vor Ort</option>
          <option value="card">Karte vor Ort</option>
        </AppSelect>
        <AppSelect
          label="Art"
          value={kind}
          onChange={(e) => change(setKind)(e.target.value)}
        >
          <option value="">Alle</option>
          <option value="payment">Zahlungen</option>
          <option value="refund">Erstattungen</option>
          <option value="correction">Korrekturen</option>
        </AppSelect>
        {isAdmin && (
          <AppButton
            onClick={() =>
              void downloadFile(
                journalCsvPath(eventId, params),
                'buchungen.csv',
              ).then((ok) => setExportFailed(!ok))
            }
          >
            CSV exportieren
          </AppButton>
        )}
      </div>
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
          description="Zu dieser Auswahl gibt es keine Buchungen."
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
