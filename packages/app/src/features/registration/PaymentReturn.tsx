import { useState } from 'react';
import { Button } from '@nennbox/ui';
import { EmbeddedCheckout } from '../payment/EmbeddedCheckout.js';
import { PaymentReturnStatus } from '../payment/PaymentReturnStatus.js';
import { startInvoiceCheckout } from '../payment/startInvoiceCheckout.js';

/**
 * Where the payer lands after the embedded checkout (`?payment=return`; the
 * older `success`/`cancelled` links of hosted checkouts end here too). It shows
 * what the server's ledger says and, while something is open, offers to pay.
 */
export function PaymentReturn({
  organizationId,
  eventSlug,
  locale,
}: {
  organizationId: string;
  eventSlug: string;
  locale: 'de' | 'en';
}) {
  const [paying, setPaying] = useState(false);
  const [unpaid, setUnpaid] = useState(false);
  const invoiceId = new URLSearchParams(window.location.search).get('invoice');
  const de = locale === 'de';
  return (
    <section
      className="registration-payment-return"
      aria-labelledby="payment-return-title"
    >
      <h2 id="payment-return-title">{de ? 'Zahlung' : 'Payment'}</h2>
      {invoiceId ? (
        <PaymentReturnStatus
          locale={locale}
          statusUrl={`/public/organizations/${encodeURIComponent(organizationId)}/invoices/${encodeURIComponent(invoiceId)}/payment-status`}
          onResult={(status) =>
            setUnpaid(status === 'open' || status === 'partially_paid')
          }
        />
      ) : (
        <p role="status">
          {de
            ? 'Die Bestätigung folgt, sobald die Zahlung verbucht ist.'
            : 'Confirmation follows once the payment is recorded.'}
        </p>
      )}
      {invoiceId && unpaid && !paying && (
        <Button type="button" onClick={() => setPaying(true)}>
          {de ? 'Jetzt bezahlen' : 'Pay now'}
        </Button>
      )}
      {invoiceId && paying && (
        <EmbeddedCheckout
          configUrl={`/public/organizations/${encodeURIComponent(organizationId)}/payment-config`}
          locale={locale}
          startCheckout={() => startInvoiceCheckout(organizationId, invoiceId)}
        />
      )}
      <a href={`/events/${encodeURIComponent(eventSlug)}/register`}>
        {de ? 'Zur Veranstaltung' : 'Back to event'}
      </a>
    </section>
  );
}
