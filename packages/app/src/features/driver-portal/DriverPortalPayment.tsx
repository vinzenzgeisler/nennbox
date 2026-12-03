import { Button } from '@nennbox/ui';
import { formatMoney } from '../../format.js';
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
  const open = payment.totalCents - payment.paidCents;
  // Nothing is owed and nothing was paid: there is no claim, so neither
  // "Bezahlt" nor a payment reference or bank details make sense.
  if (payment.totalCents === 0 && payment.paidCents === 0)
    return (
      <section className="driver-portal-panel">
        <p className="driver-portal-eyebrow">ZAHLUNG</p>
        <h2>Keine Zahlung fällig</h2>
        {waitlisted && (
          <p>Keine Zahlung fällig, solange du auf der Warteliste stehst.</p>
        )}
      </section>
    );
  return (
    <section className="driver-portal-panel">
      <p className="driver-portal-eyebrow">ZAHLUNG</p>
      <h2>
        {payment.status === 'paid'
          ? 'Bezahlt'
          : payment.status === 'partially_paid'
            ? 'Teilweise bezahlt'
            : 'Noch offen'}
      </h2>
      <p className="driver-portal-amount">
        {formatMoney(payment.totalCents, payment.currency)}
      </p>
      {payment.paidCents > 0 && payment.status !== 'paid' && (
        <p>Noch offen: {formatMoney(open, payment.currency)}</p>
      )}
      {payment.onlinePayable && (
        <>
          {payment.checkoutPending && (
            <p>
              Eine Online-Zahlung wurde begonnen, aber noch nicht abgeschlossen.
              Du kannst sie fortsetzen oder abbrechen und später bezahlen.
            </p>
          )}
          {checkoutOpen ? (
            <EmbeddedCheckout
              configUrl={`${portalUrl}/payment/config`}
              locale="de"
              startCheckout={startCheckout}
            />
          ) : (
            <Button disabled={working} onClick={() => void pay()}>
              {payment.checkoutPending
                ? 'Zahlung fortsetzen'
                : 'Jetzt online bezahlen'}
            </Button>
          )}
          {payment.checkoutPending && (
            <Button
              variant="text"
              disabled={working}
              onClick={() => void cancelPayment()}
            >
              Zahlung abbrechen
            </Button>
          )}
        </>
      )}
      <dl>
        <dt>Verwendungszweck</dt>
        <dd>{payment.paymentReference}</dd>
        {payment.accountName && (
          <>
            <dt>Empfänger</dt>
            <dd>{payment.accountName}</dd>
          </>
        )}
        {payment.iban && (
          <>
            <dt>IBAN</dt>
            <dd>{payment.iban}</dd>
          </>
        )}
        {payment.bic && (
          <>
            <dt>BIC</dt>
            <dd>{payment.bic}</dd>
          </>
        )}
      </dl>
    </section>
  );
}
