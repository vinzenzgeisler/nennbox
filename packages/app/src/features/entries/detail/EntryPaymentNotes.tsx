import { AppButton, DetailNote } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { formatMoney } from './entryDetailModel.js';
import {
  overpaymentText,
  refundIntentText,
  stuckRefundText,
} from './refundIntentText.js';

type Invoice = NonNullable<NonNullable<Entry['adminDetails']>['invoice']>;
type Stuck = (key: string, amountCents: number, currency: string) => void;

export const hasRefundablePayment = (invoice: Invoice) =>
  invoice.providerPayments.some((item) => item.refundableCents > 0);

/** Quiet notes under the payment row: overpayment, refunds in progress, what was paid. */
export function EntryPaymentNotes({
  invoice,
  busy,
  canPay,
  onReconcileRefund,
  onAbandonRefund,
}: {
  invoice: Invoice;
  busy: boolean;
  canPay: boolean;
  onReconcileRefund?: Stuck | undefined;
  onAbandonRefund?: Stuck | undefined;
}) {
  const overpayment = overpaymentText(invoice, hasRefundablePayment(invoice));
  return (
    <>
      {overpayment && <DetailNote>{overpayment}</DetailNote>}
      {invoice.refundIntent && (
        <DetailNote>
          {refundIntentText(invoice.refundIntent, invoice.currency)}
        </DetailNote>
      )}
      {invoice.stuckRefunds?.map((stuck) => (
        <DetailNote key={stuck.key}>
          {stuckRefundText(
            stuck.amountCents,
            invoice.currency,
            stuck.providerRefundId,
          )}{' '}
          {canPay && onReconcileRefund && (
            <AppButton
              tone="ghost"
              disabled={busy}
              onClick={() =>
                onReconcileRefund(
                  stuck.key,
                  stuck.amountCents,
                  invoice.currency,
                )
              }
            >
              Klärung anfordern
            </AppButton>
          )}
          {canPay && onAbandonRefund && !stuck.providerRefundId && (
            <AppButton
              tone="ghost"
              disabled={busy}
              onClick={() =>
                onAbandonRefund(stuck.key, stuck.amountCents, invoice.currency)
              }
            >
              Erstattung abbrechen
            </AppButton>
          )}
        </DetailNote>
      ))}
      {invoice.paidCents > 0 && (
        <DetailNote>
          Bezahlt: {formatMoney(invoice.paidCents, invoice.currency)} von{' '}
          {formatMoney(invoice.totalCents, invoice.currency)} · Verwendungszweck{' '}
          {invoice.paymentReference}
        </DetailNote>
      )}
    </>
  );
}
