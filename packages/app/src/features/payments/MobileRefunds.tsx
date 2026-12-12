import { useState } from 'react';
import { AppButton, AppValueRow, BottomSheet, MobileRow } from '@nennbox/ui';
import type { RefundQueueItem } from '@nennbox/contracts';
import { formatMoney } from '../../format.js';
import { refundStatusLabel, triggerLabel } from './paymentsModel.js';

const tone = {
  planned: 'offen',
  executing: 'vor',
  failed: 'neg',
  done: 'zu',
} as const;

/** Compact refund rows; the actions of an order sit in the footer of its sheet. */
export function MobileRefundList({
  items,
  canRefund,
  busy,
  onReopen,
  onAdjust,
  onManual,
}: {
  items: RefundQueueItem[];
  canRefund: boolean;
  busy: boolean;
  onReopen: (item: RefundQueueItem) => void;
  onAdjust: (item: RefundQueueItem) => void;
  onManual: (item: RefundQueueItem) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const item = items.find((entry) => entry.id === openId) ?? null;
  const payer = (entry: RefundQueueItem) =>
    entry.payer.name || entry.payer.email || '–';
  const close = () => setOpenId(null);
  const money = (cents: number | null, entry: RefundQueueItem) =>
    cents === null ? '–' : formatMoney(cents, entry.currency);
  const actions = item && canRefund && (
    <div className="nb-sheet-actions">
      {item.canExecute && (
        <AppButton
          tone="primary"
          disabled={busy}
          onClick={() => {
            close();
            onReopen(item);
          }}
        >
          Erneut ausführen
        </AppButton>
      )}
      {item.canAdjust && (
        <AppButton
          onClick={() => {
            close();
            onAdjust(item);
          }}
        >
          Anteil anpassen
        </AppButton>
      )}
      {item.canMarkManual && (
        <AppButton
          onClick={() => {
            close();
            onManual(item);
          }}
        >
          Manuell überwiesen
        </AppButton>
      )}
    </div>
  );
  return (
    <>
      <ul className="nb-mrows nb-mgroup nb-pay-group" aria-label="Erstattungen">
        {items.map((entry) => (
          <MobileRow
            key={entry.id}
            title={payer(entry)}
            detail={`${refundStatusLabel[entry.status]} · ${triggerLabel[entry.trigger]}`}
            tone={tone[entry.status]}
            value={money(entry.plannedCents, entry)}
            valueNote={`erstattet ${money(entry.refundedCents, entry)}`}
            onOpen={() => setOpenId(entry.id)}
          />
        ))}
      </ul>
      <BottomSheet
        open={item !== null}
        title={item ? `Erstattung ${item.paymentReference}` : 'Erstattung'}
        closeLabel="Schließen"
        onClose={close}
        footer={actions || undefined}
      >
        {item && (
          <div className="nb-app-stack">
            <AppValueRow label="Zahler">{payer(item)}</AppValueRow>
            <AppValueRow label="Nennung">{item.entryLabel}</AppValueRow>
            <AppValueRow label="Anlass">
              {triggerLabel[item.trigger]}
            </AppValueRow>
            <AppValueRow label="Status">
              {refundStatusLabel[item.status]}
            </AppValueRow>
            <AppValueRow label="Geplant">
              {money(item.plannedCents, item)}
            </AppValueRow>
            <AppValueRow label="Erstattet">
              {money(item.refundedCents, item)}
            </AppValueRow>
            {item.failure && (
              <AppValueRow label="Fehler">{item.failure}</AppValueRow>
            )}
            {item.overrideReason && (
              <AppValueRow label="Anpassung">
                {`${item.percentOverride} % statt ${item.percent ?? '–'} %: ${item.overrideReason}`}
              </AppValueRow>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  );
}
