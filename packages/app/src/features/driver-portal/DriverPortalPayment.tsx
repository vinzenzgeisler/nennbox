import { DriverPortalReceipts } from './DriverPortalReceipts.js';
import { useState } from 'react';
import { usePortalLocale } from './PortalLocale.js';
import { Button } from '@nennbox/ui';
import {
  CheckoutStartError,
  EmbeddedCheckout,
} from '../payment/EmbeddedCheckout.js';
import { HttpError, json, portalUrl } from './useDriverPortalAccess.js';
import type { View } from './driverPortalTypes.js';

type Payment = NonNullable<View['payment']>;

/** Asks the server to open (or resume) the checkout of the signed-in driver's invoice. */
async function startCheckout(): Promise<string> {
  try {
    const { clientSecret } = (await json(
      `${portalUrl}/payment/checkout`,
      'POST',
      {},
    )) as { clientSecret?: string };
    if (!clientSecret) throw new CheckoutStartError(502);
    return clientSecret;
  } catch (error) {
    throw error instanceof HttpError
      ? new CheckoutStartError(error.status)
      : error;
  }
}

/** Copies one bank detail on its own; banking apps read pasted fields more reliably than a combined block. */
function CopyableValue({ label, value }: { label: string; value: string }) {
  const { t } = usePortalLocale();
  const [copied, setCopied] = useState(false);
  return (
    <>
      <dt>{label}</dt>
      <dd className="driver-portal-copy">
        <span>{value}</span>
        <Button
          variant="text"
          aria-label={t.copyField.replace('{field}', label)}
          onClick={() => {
            void navigator.clipboard
              ?.writeText(value)
              .then(() => setCopied(true))
              .catch(() => setCopied(false));
          }}
        >
          {copied ? t.copied : t.copy}
        </Button>
      </dd>
    </>
  );
}

/** Payment state of the driver: pay now or later, resume or cancel an open online payment, bank details. */
export function DriverPortalPayment({
  payment,
  waitlisted,
  working,
  pay,
  checkoutOpen,
  cancelPayment,
}: {
  payment: Payment;
  /** Every entry of the driver is on the waitlist. */
  waitlisted: boolean;
  working: boolean;
  pay: () => Promise<void>;
  /** The embedded checkout is open inside this panel. */
  checkoutOpen: boolean;
  cancelPayment: () => Promise<void>;
}) {
  const { locale, t } = usePortalLocale();
  const formatMoney = (cents: number, currency: string) =>
    new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
      style: 'currency',
      currency,
    }).format(cents / 100);
  const open = payment.totalCents - payment.paidCents;
  // Nothing is owed and nothing was paid: there is no claim, so neither
  // a paid status nor a payment reference or bank details make sense.
  if (payment.totalCents === 0 && payment.paidCents === 0)
    return (
      <section className="driver-portal-panel">
        <p className="driver-portal-eyebrow">{t.payment}</p>
        <h2>{t.noPaymentDue}</h2>
        {waitlisted && <p>{t.waitlistedPayment}</p>}
        <DriverPortalReceipts />
      </section>
    );
  return (
    <section className="driver-portal-panel">
      <p className="driver-portal-eyebrow">{t.payment}</p>
      <h2>
        {payment.status === 'paid'
          ? t.paid
          : payment.status === 'partially_paid'
            ? t.partiallyPaid
            : t.outstanding}
      </h2>
      <p className="driver-portal-amount">
        {formatMoney(payment.totalCents, payment.currency)}
      </p>
      {payment.paidCents > 0 && payment.status !== 'paid' && (
        <p>
          {t.outstandingAmount} {formatMoney(open, payment.currency)}
        </p>
      )}
      {payment.onlinePayable && (
        <>
          {payment.checkoutPending && <p>{t.checkoutPending}</p>}
          {checkoutOpen ? (
            <EmbeddedCheckout
              configUrl={`${portalUrl}/payment/config`}
              locale={locale}
              startCheckout={startCheckout}
            />
          ) : (
            <Button disabled={working} onClick={() => void pay()}>
              {payment.checkoutPending ? t.resumePayment : t.payOnline}
            </Button>
          )}
          {payment.checkoutPending && (
            <Button
              variant="text"
              disabled={working}
              onClick={() => void cancelPayment()}
            >
              {t.cancelPayment}
            </Button>
          )}
        </>
      )}
      <dl>
        <CopyableValue
          label={t.paymentReference}
          value={payment.paymentReference}
        />
        {payment.accountName && (
          <CopyableValue label={t.recipient} value={payment.accountName} />
        )}
        {payment.iban && <CopyableValue label={t.iban} value={payment.iban} />}
        {payment.bic && <CopyableValue label={t.bic} value={payment.bic} />}
      </dl>
      <DriverPortalReceipts />
    </section>
  );
}
