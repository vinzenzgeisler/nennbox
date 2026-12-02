import { useState } from 'react';
import { ReasonDialog, SelectField, TextInput } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { formatMoney } from './entryDetailModel.js';
import { formatAmountInput } from '../../../format.js';
import { parseEuroToCents } from './EntryPaymentDialog.js';

type Invoice = NonNullable<NonNullable<Entry['adminDetails']>['invoice']>;

export function EntryRefundDialog({
  invoice,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  invoice: Invoice;
  busy: boolean;
  error?: string | undefined;
  onConfirm: (
    providerPaymentId: string,
    amountCents: number,
    reason: string,
    idempotencyKey: string,
    refundedOn?: string,
  ) => void;
  onClose: () => void;
}) {
  const payments = [
    ...invoice.providerPayments,
    ...(invoice.manualPayments ?? []).map((p) => ({
      providerPaymentId: `manual:${p.paymentId}`,
      refundableCents: p.refundableCents,
    })),
  ].filter((payment) => payment.refundableCents > 0);
  const [providerPaymentId, setProviderPaymentId] = useState(
    payments[0]?.providerPaymentId ?? '',
  );
  const selected = payments.find(
    (payment) => payment.providerPaymentId === providerPaymentId,
  );
  const manual = providerPaymentId.startsWith('manual:');
  const [amount, setAmount] = useState(() =>
    formatAmountInput(payments[0]?.refundableCents ?? 0),
  );
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [refundedOn, setRefundedOn] = useState(() =>
    new Date().toLocaleDateString('sv-SE'),
  );
  const cents = parseEuroToCents(amount);
  const valid =
    !!selected &&
    cents !== null &&
    cents <= selected.refundableCents &&
    (!manual || !!refundedOn);
  return (
    <ReasonDialog
      open
      title={manual ? 'Überweisungsrückzahlung erfassen' : 'Stripe-Erstattung'}
      message={
        selected
          ? `${manual ? 'Nur eine bereits ausgeführte Rücküberweisung erfassen. Es wird keine Überweisung ausgelöst. ' : ''}Noch erstattbar: ${formatMoney(selected.refundableCents, invoice.currency)}. Bereits bezahlt: ${formatMoney(invoice.paidCents, invoice.currency)}.`
          : 'Keine erstattbare Zahlung verfügbar.'
      }
      reasonLabel="Grund für die Erstattung (für das Protokoll erforderlich)"
      confirmLabel={manual ? 'Rückzahlung erfassen' : 'Erstattung auslösen'}
      cancelLabel="Abbrechen"
      closeLabel="Dialog schließen"
      confirmTone="danger"
      busy={busy}
      error={error}
      confirmDisabled={!valid}
      onConfirm={(reason) =>
        selected &&
        cents !== null &&
        onConfirm(
          providerPaymentId,
          cents,
          reason,
          idempotencyKey,
          ...(manual ? [refundedOn] : []),
        )
      }
      onClose={onClose}
    >
      {payments.length > 1 && (
        <SelectField
          label="Zahlung"
          value={providerPaymentId}
          onChange={(event) => {
            const next = payments.find(
              (payment) => payment.providerPaymentId === event.target.value,
            );
            setProviderPaymentId(event.target.value);
            setAmount(formatAmountInput(next?.refundableCents ?? 0));
          }}
        >
          {payments.map((payment) => (
            <option
              key={payment.providerPaymentId}
              value={payment.providerPaymentId}
            >
              {payment.providerPaymentId.startsWith('manual:')
                ? 'Überweisung: '
                : 'Stripe: '}
              {formatMoney(payment.refundableCents, invoice.currency)}
            </option>
          ))}
        </SelectField>
      )}
      {manual && (
        <TextInput
          label="Datum der Rücküberweisung"
          type="date"
          value={refundedOn}
          onChange={(event) => setRefundedOn(event.target.value)}
        />
      )}
      <TextInput
        label={`Erstattungsbetrag (${invoice.currency})`}
        inputMode="decimal"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        {...(amount && !valid
          ? {
              error:
                'Betrag darf den noch erstattbaren Anteil nicht überschreiten.',
            }
          : {})}
      />
    </ReasonDialog>
  );
}
