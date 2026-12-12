import { useCallback, useState } from 'react';
import {
  AppActions,
  AppButton,
  AppDialog,
  AppNotice,
  AppValueRow,
  BottomSheet,
  ReasonDialog,
  useCompactTouch,
} from '@nennbox/ui';
import type { LedgerRow } from '@nennbox/contracts';
import { formatDay, formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { BookPaymentDialog, type BookInput } from './BookPaymentDialog.js';
import { downloadFile, paymentsApi, receiptPath } from './paymentsApi.js';
import {
  dueText,
  entryLabel,
  kindLabel,
  methodLabel,
  payerLabel,
  statusLabel,
} from './paymentsModel.js';

import { MobileInvoiceSummary } from './MobileInvoiceSummary.js';

type Dialog = 'book' | 'cancel' | null;

/** One invoice with its ledger and the actions that make sense for it. */
export function ReceivableDrawer({
  invoiceId,
  onClose,
  onChanged,
  initialBook = false,
}: {
  invoiceId: string;
  initialBook?: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.detail(invoiceId, signal),
    [invoiceId],
  );
  const { state, reload } = useRemoteResource(load);
  const canWrite = useSessionPermission('payment:write');
  const compact = useCompactTouch();
  const [dialog, setDialog] = useState<Dialog>(initialBook ? 'book' : null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const done = () => {
    setDialog(null);
    setMessage(undefined);
    reload();
    onChanged();
  };
  const run = async (
    action: () => Promise<{ ok: boolean; message?: string }>,
  ) => {
    setBusy(true);
    setMessage(undefined);
    const outcome = await action();
    setBusy(false);
    if (outcome.ok) done();
    else {
      setMessage(outcome.message);
      // A refusal often means somebody else changed the invoice: show the current state.
      reload();
      onChanged();
    }
  };
  const detail = state.status === 'ready' ? state.data : null;
  const receivable = detail?.receivable;
  const money = (cents: number) => formatMoney(cents, receivable?.currency);
  const title = receivable
    ? `Rechnung ${receivable.paymentReference}`
    : 'Rechnung';
  const actions =
    canWrite &&
    detail &&
    receivable &&
    receivable.openCents > 0 &&
    receivable.status !== 'cancelled' ? (
      <>
        <AppButton tone="primary" onClick={() => setDialog('book')}>
          Zahlung buchen
        </AppButton>
        {detail.nextReminderLevel !== null && (
          <AppButton
            disabled={busy}
            onClick={() => void run(() => paymentsApi.remind(invoiceId))}
          >
            {`Erinnerung ${detail.nextReminderLevel} senden`}
          </AppButton>
        )}
        <AppButton tone="danger" onClick={() => setDialog('cancel')}>
          Rechnung stornieren
        </AppButton>
      </>
    ) : null;
  const content = (
    <>
      {state.status === 'loading' && <LoadingNotice subject="Die Rechnung" />}
      {state.status === 'error' && (
        <RemoteError
          appDesign
          subject="Die Rechnung"
          kind={state.kind}
          onRetry={reload}
        />
      )}
      {detail && receivable && (
        <div className="nb-app-stack">
          {compact ? (
            <MobileInvoiceSummary invoice={receivable} />
          ) : (
            <>
              <AppValueRow label="Zahler">
                {payerLabel(receivable)}
                {receivable.payer.email && receivable.payer.name
                  ? ` (${receivable.payer.email})`
                  : ''}
              </AppValueRow>
              <AppValueRow label="Nennungen">
                {entryLabel(receivable)}
              </AppValueRow>
              <AppValueRow label="Status">
                {statusLabel[receivable.status]}
              </AppValueRow>
              <AppValueRow label="Betrag">
                {money(receivable.totalCents)}
              </AppValueRow>
              <AppValueRow label="Bezahlt">
                {money(receivable.paidCents)}
              </AppValueRow>
              <AppValueRow label="Offen">
                {money(receivable.openCents)}
              </AppValueRow>
              <AppValueRow label="Fällig">{dueText(receivable)}</AppValueRow>
            </>
          )}
          {receivable.checkoutPending && (
            <AppNotice tone="info">Eine Online-Zahlung läuft gerade.</AppNotice>
          )}
          {detail.cancelledAt && (
            <AppNotice tone="info" title="Storniert">
              {formatDay(detail.cancelledAt)}: {detail.cancelledReason}
            </AppNotice>
          )}
          {message && <AppNotice tone="error">{message}</AppNotice>}
          {!compact && actions && <AppActions>{actions}</AppActions>}
          {(!compact || detail.ledger.length > 0) && (
            <>
              <h3>Buchungen dieser Rechnung</h3>
              {detail.ledger.length === 0 ? (
                <p>Noch keine Buchungen.</p>
              ) : (
                <ul
                  className="nb-pay-ledger"
                  aria-label="Buchungen dieser Rechnung"
                >
                  {detail.ledger.map((row) => (
                    <LedgerItem
                      key={row.id}
                      row={row}
                      currency={receivable.currency}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
          {detail.reminders.length > 0 && (
            <>
              <h3>Erinnerungen</h3>
              <ul
                className="nb-pay-ledger"
                aria-label="Versendete Erinnerungen"
              >
                {detail.reminders.map((reminder) => (
                  <li key={reminder.id}>
                    <strong>{`Stufe ${reminder.level}, ${reminder.mode === 'automatic' ? 'automatisch' : 'manuell'}`}</strong>
                    <span className="nb-pay-sub">
                      {formatDay(reminder.createdAt)} · {reminder.actor}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  );
  const dialogs =
    detail && receivable ? (
      <>
        <BookPaymentDialog
          open={dialog === 'book'}
          title="Zahlung buchen"
          openCents={receivable.openCents}
          methods={detail.activeMethods}
          busy={busy}
          error={message}
          onClose={() => setDialog(null)}
          onConfirm={(input: BookInput) =>
            void run(() =>
              paymentsApi.book(
                invoiceId,
                {
                  amountCents: input.amountCents ?? receivable.openCents,
                  method: input.method,
                  reason: input.reason,
                  receivedOn: input.receivedOn,
                },
                receivable.openCents,
              ),
            )
          }
        />
        <ReasonDialog
          open={dialog === 'cancel'}
          title="Rechnung stornieren"
          message="Die Rechnung wird storniert und kann nicht mehr bezahlt werden. Bereits bezahlte Rechnungen lassen sich nicht stornieren."
          reasonLabel="Grund"
          confirmLabel="Stornieren"
          confirmTone="danger"
          cancelLabel="Abbrechen"
          closeLabel="Schließen"
          busy={busy}
          error={message}
          onClose={() => setDialog(null)}
          onConfirm={(reason) =>
            void run(() => paymentsApi.cancel(invoiceId, reason))
          }
        />
      </>
    ) : null;
  // Phone: a sheet whose footer keeps booking and reminding in the thumb zone.
  return compact ? (
    <>
      <BottomSheet
        open
        title="Rechnung"
        closeLabel="Schließen"
        onClose={onClose}
        footer={
          actions && (
            <div className="nb-sheet-actions nb-pay-invoice-actions">
              {actions}
            </div>
          )
        }
      >
        {content}
      </BottomSheet>
      {dialogs}
    </>
  ) : (
    <AppDialog open title={title} closeLabel="Schließen" onClose={onClose}>
      {content}
      {dialogs}
    </AppDialog>
  );
}

function LedgerItem({ row, currency }: { row: LedgerRow; currency: string }) {
  return (
    <li>
      <strong>
        {kindLabel[row.kind]} {formatMoney(row.amountCents, currency)} ·{' '}
        {methodLabel[row.method]}
      </strong>
      <span className="nb-pay-sub">
        {formatDay(row.occurredAt)} · {row.actor}
        {row.reason ? ` · ${row.reason}` : ''}
      </span>
      {row.kind !== 'correction' && (
        <AppButton
          tone="ghost"
          className="nb-pay-link"
          onClick={() =>
            void downloadFile(receiptPath(row.id), `beleg-${row.id}.pdf`, true)
          }
        >
          Beleg (PDF)
        </AppButton>
      )}
    </li>
  );
}
