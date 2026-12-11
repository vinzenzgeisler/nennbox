import { useCallback, useState } from 'react';
import { AppButton, AppEmptyState, AppTextInput } from '@nennbox/ui';
import { formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import type { BankLine } from './bankApi.js';
import { CashDialog } from './CashDialog.js';
import { paymentsApi } from './paymentsApi.js';
import { payerLabel } from './paymentsModel.js';

/** Search the open invoices and pick the one a bank line belongs to. */
export function BankAssign({
  eventId,
  line,
  busy,
  error,
  onPick,
  onClose,
}: {
  eventId: string;
  line: BankLine;
  busy: boolean;
  error: string | undefined;
  onPick: (invoiceId: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState(line.payerName ?? '');
  const load = useCallback(
    (signal: AbortSignal) =>
      paymentsApi.receivables(
        eventId,
        {
          scope: 'open',
          sort: 'payer',
          search: search.trim(),
          limit: 20,
          offset: 0,
        },
        signal,
      ),
    [eventId, search],
  );
  const { state, reload } = useRemoteResource(load);
  return (
    <CashDialog
      title={`Eingang über ${formatMoney(line.amountCents, line.currency)} zuordnen`}
      onClose={onClose}
      busy={busy}
      error={error}
    >
      <AppTextInput
        label="Rechnung suchen (Name oder Referenz)"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {state.status === 'loading' && <LoadingNotice subject="Die Rechnungen" />}
      {state.status === 'error' && (
        <RemoteError
          appDesign
          subject="Die Rechnungen"
          kind={state.kind}
          onRetry={reload}
        />
      )}
      {state.status === 'ready' &&
        (state.data.items.length === 0 ? (
          <AppEmptyState
            title="Keine offene Rechnung gefunden"
            description="Suche mit einem anderen Namen oder der Zahlungsreferenz."
          />
        ) : (
          <ul className="nb-pay-picks" aria-label="Offene Rechnungen">
            {state.data.items.map((item) => (
              <li key={item.invoiceId}>
                <span>
                  <strong>{payerLabel(item)}</strong>
                  <span className="nb-pay-sub">
                    {`${item.paymentReference} · offen ${formatMoney(item.openCents, item.currency)}`}
                    {item.openCents < line.amountCents &&
                      ' · Eingang ist höher'}
                  </span>
                </span>
                <AppButton
                  disabled={busy || item.openCents < line.amountCents}
                  onClick={() => onPick(item.invoiceId)}
                >
                  Hierher buchen
                </AppButton>
              </li>
            ))}
          </ul>
        ))}
    </CashDialog>
  );
}
