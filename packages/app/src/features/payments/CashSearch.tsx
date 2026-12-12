import { useCallback, useState } from 'react';
import {
  AppButton,
  AppSelect,
  MobileRow,
  NumberPadSearch,
  useCompactTouch,
} from '@nennbox/ui';
import type { Receivable } from '@nennbox/contracts';
import { formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { cashSearchText } from './cashApi.js';
import { CashDialog } from './CashDialog.js';
import { paymentsApi } from './paymentsApi.js';
import { entryLabel, payerLabel } from './paymentsModel.js';

export function CashSearch({
  eventId,
  busy,
  error,
  onClearError,
  onBook,
}: {
  eventId: string;
  busy: boolean;
  error: string | undefined;
  onClearError: () => void;
  onBook: (
    invoice: Receivable,
    method: 'cash' | 'card',
    done: () => void,
  ) => void;
}) {
  const compact = useCompactTouch();
  const [search, setSearch] = useState('');
  const [numeric, setNumeric] = useState(false);
  const [selected, setSelected] = useState<Receivable | null>(null);
  const [method, setMethod] = useState<'cash' | 'card'>('cash');
  const query = cashSearchText(search);
  const load = useCallback(
    (signal: AbortSignal) =>
      paymentsApi.receivables(
        eventId,
        {
          scope: 'open',
          sort: 'payer',
          search: query,
          limit: 30,
          offset: 0,
        },
        signal,
      ),
    [eventId, query],
  );
  const { state, reload } = useRemoteResource(load);
  const onsite = state.status === 'ready' && state.data.activeMethods.onsite;
  return (
    <div className="nb-cash-fields">
      <NumberPadSearch
        value={search}
        onChange={setSearch}
        numeric={numeric}
        onNumericChange={setNumeric}
        labels={{
          search: 'Name, Startnummer, Referenz oder QR-Inhalt',
          placeholder: 'Name, Startnummer oder Referenz',
          numberMode: 'Ziffernblock öffnen',
          textMode: 'Textsuche öffnen',
          clear: 'Suche leeren',
          backspace: 'Letzte Ziffer löschen',
          done: 'Fertig',
        }}
      />
      <p>
        QR-Inhalt mit einem Scanner einlesen oder einfügen. Gesucht werden
        offene Rechnungen.
      </p>
      {state.status === 'loading' && (
        <LoadingNotice subject="Die offenen Rechnungen" />
      )}
      {state.status === 'error' && (
        <RemoteError
          appDesign
          subject="Die offenen Rechnungen"
          kind={state.kind}
          onRetry={reload}
        />
      )}
      {state.status === 'ready' && (
        <>
          {!onsite && <p role="alert">Zahlung vor Ort ist nicht mehr aktiv.</p>}
          <p>
            {state.data.total} offene Rechnung(en)
            {state.data.total > 30
              ? ' · Die ersten 30 Treffer. Bitte Suche eingrenzen.'
              : ''}
          </p>
          {state.data.items.length === 0 && (
            <p>Keine offenen Rechnungen gefunden.</p>
          )}
          <ul
            className={
              compact ? 'nb-mrows nb-mgroup nb-pay-group' : 'nb-cash-results'
            }
            aria-label="Offene Rechnungen"
          >
            {state.data.items.map((row) =>
              compact ? (
                <MobileRow
                  key={row.invoiceId}
                  title={payerLabel(row)}
                  detail={row.paymentReference}
                  value={formatMoney(row.openCents, row.currency)}
                  onOpen={() => {
                    if (
                      busy ||
                      !onsite ||
                      row.openCents <= 0 ||
                      row.status === 'cancelled'
                    )
                      return;
                    onClearError();
                    setSelected(row);
                    setMethod('cash');
                    setNumeric(false);
                  }}
                />
              ) : (
                <li key={row.invoiceId}>
                  <AppButton
                    disabled={
                      busy ||
                      !onsite ||
                      row.openCents <= 0 ||
                      row.status === 'cancelled'
                    }
                    onClick={() => {
                      onClearError();
                      setSelected(row);
                      setMethod('cash');
                      setNumeric(false);
                    }}
                  >
                    <span>
                      {payerLabel(row)}
                      <small className="nb-pay-sub">
                        {entryLabel(row)} · {row.paymentReference}
                      </small>
                    </span>
                    <strong>{formatMoney(row.openCents, row.currency)}</strong>
                  </AppButton>
                </li>
              ),
            )}
          </ul>
        </>
      )}
      {selected && (
        <CashDialog
          title="Zahlung kassieren"
          onClose={() => {
            setSelected(null);
            onClearError();
            reload();
          }}
          busy={busy}
          error={error}
          disabled={!onsite}
          confirmLabel={
            method === 'cash'
              ? 'Barzahlung bestätigen'
              : 'Kartenzahlung bestätigen'
          }
          onConfirm={() =>
            onBook(selected, method, () => {
              setSelected(null);
              setSearch('');
              reload();
            })
          }
        >
          <h3>{payerLabel(selected)}</h3>
          <p>
            {entryLabel(selected)} · {selected.paymentReference}
          </p>
          <p>
            Offener Betrag:{' '}
            <strong>
              {formatMoney(selected.openCents, selected.currency)}
            </strong>
          </p>
          {selected.checkoutPending && (
            <p role="alert">
              Für diese Rechnung läuft eine Online-Zahlung. Bitte vor dem
              Kassieren prüfen.
            </p>
          )}
          <AppSelect
            label="Zahlungsart"
            value={method}
            onChange={(event) =>
              setMethod(event.target.value as 'cash' | 'card')
            }
          >
            <option value="cash">Bar vor Ort</option>
            <option value="card">Karte vor Ort</option>
          </AppSelect>
          <p>
            {method === 'cash'
              ? 'Bestätige erst, wenn du den vollständigen Betrag erhalten hast.'
              : 'Bestätige erst nach erfolgreicher Zahlung am Kartenterminal. Hier wird keine Kartenzahlung ausgelöst.'}
          </p>
        </CashDialog>
      )}
    </div>
  );
}
