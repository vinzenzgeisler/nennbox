import { useCallback, useState } from 'react';
import {
  AppButton,
  AppEmptyState,
  AppNotice,
  AppStatusPill,
  AppTable,
  AppTextInput,
  AppView,
  ReasonDialog,
  useCompactTouch,
} from '@nennbox/ui';
import type { RefundQueueItem } from '@nennbox/contracts';
import { formatAmountInput, formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { MobileRefundList } from './MobileRefunds.js';
import { paymentsApi } from './paymentsApi.js';
import {
  parseAmount,
  refundStatusLabel,
  triggerLabel,
} from './paymentsModel.js';
import './payments.css';
import './payments-mobile.css';

type Action = { kind: 'adjust' | 'manual'; item: RefundQueueItem } | null;
const tone = {
  planned: 'offen',
  executing: 'vor',
  failed: 'neg',
  done: 'zu',
} as const;

/** Queue of refund orders after withdrawal, rejection or late payment. */
export function PaymentsRefunds({ eventId }: { eventId: string }) {
  const canRefund = useSessionPermission('payment:refund');
  const compact = useCompactTouch();
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.refunds(eventId, signal),
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  const [action, setAction] = useState<Action>(null);
  const [percent, setPercent] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const run = async (
    call: () => ReturnType<typeof paymentsApi.refundAction>,
  ) => {
    setBusy(true);
    setMessage(undefined);
    const outcome = await call();
    setBusy(false);
    if (outcome.ok) {
      setAction(null);
      reload();
    } else setMessage(outcome.message);
  };
  if (state.status === 'loading')
    return <LoadingNotice subject="Die Erstattungen" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Erstattungen"
        kind={state.kind}
        onRetry={reload}
      />
    );
  const { items, providerAvailable } = state.data;
  const open = (kind: 'adjust' | 'manual', item: RefundQueueItem) => {
    setMessage(undefined);
    setPercent(String(item.percentOverride ?? item.percent ?? 100));
    setAmount(formatAmountInput(item.plannedCents ?? item.paidOnlineCents));
    setAction({ kind, item });
  };
  const percentValue = Number(percent);
  const percentValid = /^\d{1,3}$/.test(percent) && percentValue <= 100;
  return (
    <AppView>
      {!providerAvailable && (
        <AppNotice tone="info">
          Online-Erstattungen sind auf diesem Server nicht eingerichtet.
          Erstattungen können als manuell überwiesen markiert werden.
        </AppNotice>
      )}
      {items.length === 0 ? (
        <AppEmptyState
          title="Keine Erstattungen"
          description="Erstattungsaufträge entstehen, wenn Nennungen zurückgezogen, abgelehnt oder abgesagt werden."
        />
      ) : compact ? (
        <MobileRefundList
          items={items}
          canRefund={canRefund}
          busy={busy}
          onReopen={(item) =>
            void run(() => paymentsApi.refundAction(item.id, 'reopen', {}))
          }
          onAdjust={(item) => open('adjust', item)}
          onManual={(item) => open('manual', item)}
        />
      ) : (
        <AppTable
          headers={[
            'Zahler',
            'Anlass',
            'Status',
            'Geplant',
            'Erstattet',
            'Aktionen',
          ]}
        >
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <strong>{item.payer.name || item.payer.email || '–'}</strong>
                <span className="nb-pay-sub">
                  {item.paymentReference} · {item.entryLabel}
                </span>
              </td>
              <td>{triggerLabel[item.trigger]}</td>
              <td>
                <AppStatusPill status={tone[item.status]}>
                  {refundStatusLabel[item.status]}
                </AppStatusPill>
                {item.failure && (
                  <span className="nb-pay-sub">{item.failure}</span>
                )}
                {item.overrideReason && (
                  <span className="nb-pay-sub">
                    {`${item.percentOverride} % statt ${item.percent ?? '–'} %: ${item.overrideReason}`}
                  </span>
                )}
              </td>
              <td className="nb-pay-money">
                {item.plannedCents === null
                  ? '–'
                  : formatMoney(item.plannedCents, item.currency)}
              </td>
              <td className="nb-pay-money">
                {formatMoney(item.refundedCents, item.currency)}
              </td>
              <td>
                {canRefund ? (
                  <div className="nb-app-inline">
                    {item.canExecute && (
                      <AppButton
                        disabled={busy}
                        onClick={() =>
                          void run(() =>
                            paymentsApi.refundAction(item.id, 'reopen', {}),
                          )
                        }
                      >
                        Erneut ausführen
                      </AppButton>
                    )}
                    {item.canAdjust && (
                      <AppButton onClick={() => open('adjust', item)}>
                        Anteil anpassen
                      </AppButton>
                    )}
                    {item.canMarkManual && (
                      <AppButton onClick={() => open('manual', item)}>
                        Manuell überwiesen
                      </AppButton>
                    )}
                  </div>
                ) : (
                  '–'
                )}
              </td>
            </tr>
          ))}
        </AppTable>
      )}
      <ReasonDialog
        open={action?.kind === 'adjust'}
        title="Erstattungsanteil anpassen"
        message="Der Anteil des online gezahlten Betrags, der zurückgegeben wird. Die Änderung wird mit dem Grund festgehalten."
        reasonLabel="Grund"
        confirmLabel="Anpassen"
        cancelLabel="Abbrechen"
        closeLabel="Schließen"
        busy={busy}
        confirmDisabled={!percentValid}
        error={message}
        onClose={() => setAction(null)}
        onConfirm={(reason) =>
          action &&
          void run(() =>
            paymentsApi.refundAction(action.item.id, 'adjust', {
              percent: percentValue,
              reason,
            }),
          )
        }
      >
        <AppTextInput
          label="Anteil in Prozent"
          inputMode="numeric"
          value={percent}
          onChange={(event) => setPercent(event.target.value)}
        />
      </ReasonDialog>
      <ReasonDialog
        open={action?.kind === 'manual'}
        title="Als manuell überwiesen markieren"
        message="Das Geld wurde außerhalb des Zahlungsanbieters zurücküberwiesen. Der Betrag wird im Kassenbuch gebucht."
        reasonLabel="Notiz"
        confirmLabel="Markieren"
        cancelLabel="Abbrechen"
        closeLabel="Schließen"
        busy={busy}
        confirmDisabled={parseAmount(amount) === null}
        error={message}
        onClose={() => setAction(null)}
        onConfirm={(reason) => {
          const cents = parseAmount(amount);
          if (action && cents)
            void run(() =>
              paymentsApi.refundAction(action.item.id, 'manual', {
                amountCents: cents,
                reason,
              }),
            );
        }}
      >
        <AppTextInput
          label="Zurücküberwiesener Betrag in Euro"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </ReasonDialog>
    </AppView>
  );
}
