import { AppStatusPill, AppValueRow } from '@nennbox/ui';
import type { Receivable } from '@nennbox/contracts';
import { formatDay, formatMoney } from '../../format.js';
import {
  dueShort,
  entryLabel,
  payerLabel,
  receivableTone,
} from './paymentsModel.js';

export function MobileInvoiceSummary({ invoice }: { invoice: Receivable }) {
  return (
    <div className="nb-pay-invoice-summary">
      <h3>{formatMoney(invoice.openCents, invoice.currency)} offen</h3>
      <div className="nb-pay-invoice-due">
        <AppStatusPill
          status={receivableTone(invoice)}
          data-overdue={
            !!invoice.overdueDays && invoice.overdueDays > 0 ? '' : undefined
          }
        >
          {dueShort(invoice)}
        </AppStatusPill>
        {invoice.dueAt &&
          invoice.overdueDays !== null &&
          invoice.overdueDays > 0 && (
            <span>fällig am {formatDay(invoice.dueAt)}</span>
          )}
      </div>
      <div className="nb-pay-invoice-facts">
        <AppValueRow label="Referenz">{invoice.paymentReference}</AppValueRow>
        <AppValueRow label="Zahler">{payerLabel(invoice)}</AppValueRow>
        {invoice.payer.email && invoice.payer.name && (
          <AppValueRow label="E-Mail">{invoice.payer.email}</AppValueRow>
        )}
        <AppValueRow label="Nennung">{entryLabel(invoice)}</AppValueRow>
        {invoice.paidCents > 0 && (
          <AppValueRow label="Bereits bezahlt">
            {formatMoney(invoice.paidCents, invoice.currency)}
          </AppValueRow>
        )}
      </div>
    </div>
  );
}
