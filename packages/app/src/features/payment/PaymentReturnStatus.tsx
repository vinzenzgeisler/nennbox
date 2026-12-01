import { useEffect, useState } from 'react';
import { Banner } from '@nennbox/ui';

type Status = 'paid' | 'partially_paid' | 'open' | 'cancelled';

const copy = {
  de: {
    paid: 'Zahlung eingegangen. Vielen Dank!',
    waiting:
      'Deine Zahlung wurde an den Zahlungsdienstleister übermittelt. Die Bestätigung folgt, sobald die Zahlung verbucht ist.',
    open: 'Es ist noch keine Zahlung verbucht. Prüfe bei einer bereits abgeschlossenen Zahlung zunächst den Zahlungsstand, bevor du erneut bezahlst.',
    partial: 'Ein Teil der Zahlung ist eingegangen. Der Rest ist noch offen.',
    cancelled:
      'Diese Rechnung wurde storniert. Den Zahlungs- und Erstattungsstand erhältst du beim Veranstalter.',
    unknown: 'Der Zahlungsstand konnte nicht abgerufen werden.',
  },
  en: {
    paid: 'Payment received. Thank you!',
    waiting:
      'Your payment was sent to the payment provider. Confirmation follows once the payment is recorded.',
    open: 'No payment has been recorded yet. If you already completed a payment, check its status before paying again.',
    partial: 'Part of the payment has arrived. The rest is still open.',
    cancelled:
      'This invoice was cancelled. Contact the organizer for its payment and refund status.',
    unknown: 'The payment status could not be loaded.',
  },
} as const;

/**
 * The payer returns here after the embedded checkout. The state comes from the
 * server's ledger, which the provider's signed webhook updates: the URL alone
 * proves nothing. The webhook may arrive a few seconds after the payer, so
 * the page asks again for a short while before it says "processing".
 */
export function PaymentReturnStatus({
  statusUrl,
  locale,
  onResult,
  attempts = 8,
  intervalMs = 2500,
}: {
  statusUrl: string;
  locale: 'de' | 'en';
  /** Lets the caller offer "pay again" only while the invoice is still open. */
  onResult?: (status: Status | 'unknown') => void;
  attempts?: number;
  intervalMs?: number;
}) {
  const t = copy[locale];
  const [status, setStatus] = useState<Status | 'unknown' | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (remaining: number) => {
      let next: Status | 'unknown' = 'unknown';
      let open = false;
      try {
        const response = await fetch(statusUrl, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (response.ok) {
          const body = (await response.json()) as {
            status: Status;
            checkoutOpen: boolean;
          };
          next = body.status;
          open = body.checkoutOpen;
        }
      } catch {
        next = 'unknown';
      }
      if (cancelled) return;
      setStatus(next);
      setCheckoutOpen(open);
      onResult?.(next);
      // Still unpaid with a checkout the provider has not reported on yet.
      if (
        (next === 'open' || next === 'partially_paid') &&
        open &&
        remaining > 1
      )
        timer = setTimeout(() => void check(remaining - 1), intervalMs);
    };
    void check(attempts);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [statusUrl, attempts, intervalMs, onResult]);

  if (status === null)
    return (
      <p role="status">{locale === 'de' ? 'Wird geprüft …' : 'Checking …'}</p>
    );
  if (status === 'paid') return <Banner tone="success">{t.paid}</Banner>;
  if (status === 'unknown') return <Banner tone="warning">{t.unknown}</Banner>;
  if (status === 'cancelled') return <Banner tone="info">{t.cancelled}</Banner>;
  if (checkoutOpen)
    return (
      <Banner tone="info">
        {status === 'partially_paid' ? t.partial : t.waiting}
      </Banner>
    );
  return (
    <Banner tone="info">
      {status === 'partially_paid' ? t.partial : t.open}
    </Banner>
  );
}
