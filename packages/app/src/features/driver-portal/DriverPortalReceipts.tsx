import { useState } from 'react';
import { Button, ParticipantRecord } from '@nennbox/ui';
import { usePortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';

type Receipt = {
  id: string;
  amountCents: number;
  currency: string;
  occurredAt: string;
};

/** Only booked ledger rows have receipts, including refunds and corrections. */
export function DriverPortalReceipts() {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const data = (await json(`${portalUrl}/payment/receipts`)) as {
        receipts: Receipt[];
      };
      setReceipts(data.receipts);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <section aria-label={de ? 'Zahlungsbelege' : 'Payment receipts'}>
      <h3>{de ? 'Zahlungsbelege' : 'Payment receipts'}</h3>
      {receipts === null && (
        <Button variant="text" disabled={loading} onClick={() => void load()}>
          {loading
            ? de
              ? 'Wird geladen …'
              : 'Loading …'
            : de
              ? 'Belege anzeigen'
              : 'Show receipts'}
        </Button>
      )}
      {failed && (
        <p role="alert">
          {de
            ? 'Belege konnten nicht geladen werden. Bitte erneut versuchen.'
            : 'Could not load receipts. Please try again.'}
        </p>
      )}
      {receipts?.length === 0 && (
        <p>
          {de
            ? 'Noch keine Zahlungen gebucht.'
            : 'No payments have been booked yet.'}
        </p>
      )}
      {!!receipts?.length && (
        <div>
          <p>
            {de
              ? 'Belege für gebuchte Zahlungen und Erstattungen. Keine Rechnung.'
              : 'Receipts for booked payments and refunds. Not an invoice.'}
          </p>
          {receipts.map((receipt) => (
            <ParticipantRecord
              key={receipt.id}
              title={
                receipt.amountCents < 0
                  ? de
                    ? 'Erstattung'
                    : 'Refund'
                  : de
                    ? 'Zahlung'
                    : 'Payment'
              }
              action={
                <a
                  href={`${portalUrl}/payment/receipts/${encodeURIComponent(receipt.id)}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {receipt.amountCents < 0
                    ? de
                      ? 'Erstattungsbeleg'
                      : 'Refund receipt'
                    : de
                      ? 'Zahlungsbeleg'
                      : 'Payment receipt'}
                  {' · '}
                  {new Intl.DateTimeFormat(locale).format(
                    new Date(receipt.occurredAt),
                  )}
                  {' · '}
                  {new Intl.NumberFormat(locale, {
                    style: 'currency',
                    currency: receipt.currency,
                  }).format(receipt.amountCents / 100)}{' '}
                  (PDF)
                </a>
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
