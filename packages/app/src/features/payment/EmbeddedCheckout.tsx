// The pure entry loads Stripe.js only when a payment is opened; the default entry
// would fetch it from js.stripe.com on every page that imports this module.
import { loadStripe } from '@stripe/stripe-js/pure';
import type { StripeEmbeddedCheckout } from '@stripe/stripe-js';
import { useEffect, useRef, useState } from 'react';
import { Banner, Button } from '@nennbox/ui';

/** The server refused to open a checkout; `status` tells why (409: already paid or being paid). */
export class CheckoutStartError extends Error {
  constructor(readonly status: number) {
    super('Checkout could not be started');
  }
}

/** Public browser configuration of the payment provider (never a secret). */
async function loadClientConfig(configUrl: string) {
  const response = await fetch(configUrl, {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!response.ok) throw new CheckoutStartError(response.status);
  return (await response.json()) as {
    publishableKey: string;
    accountId?: string;
  };
}

const copy = {
  de: {
    loading: 'Zahlung wird geöffnet …',
    notStarted: 'Zahlung nicht gestartet',
    retry: 'Erneut versuchen',
    pending:
      'Für diese Nennung läuft bereits eine Zahlung, oder sie wurde schon bezahlt. Der Zahlungsstand wird aktualisiert, sobald die Zahlung bestätigt ist.',
    label: 'Online bezahlen',
  },
  en: {
    loading: 'Opening payment …',
    notStarted: 'Payment not started',
    retry: 'Try again',
    pending:
      'A payment for this entry is already running, or it has been paid. The status updates as soon as the payment is confirmed.',
    label: 'Pay online',
  },
} as const;

/**
 * Mounts the provider's embedded checkout inside the page. `startCheckout`
 * asks the server for a checkout of the open balance and returns its client
 * secret; it may be called again on retry and the server resumes an unpaid
 * checkout instead of opening a second one. When the payer has paid, the
 * provider sends the browser to the return URL the server chose.
 */
export function EmbeddedCheckout({
  configUrl,
  startCheckout,
  locale,
}: {
  /** Public endpoint with the publishable key; the page that mounts it knows its tenant. */
  configUrl: string;
  startCheckout: () => Promise<string>;
  locale: 'de' | 'en';
}) {
  const t = copy[locale];
  const mountPoint = useRef<HTMLDivElement>(null);
  const start = useRef(startCheckout);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'busy'>(
    'loading',
  );

  // Kept current for retries without restarting the mounted checkout; declared
  // before the mounting effect so that one always sees the latest function.
  useEffect(() => {
    start.current = startCheckout;
  });

  useEffect(() => {
    let cancelled = false;
    let checkout: StripeEmbeddedCheckout | null = null;
    void (async () => {
      try {
        const [clientSecret, config] = await Promise.all([
          start.current(),
          loadClientConfig(configUrl),
        ]);
        const stripe = await loadStripe(
          config.publishableKey,
          config.accountId ? { stripeAccount: config.accountId } : undefined,
        );
        if (!stripe) throw new Error('Stripe.js unavailable');
        checkout = await stripe.createEmbeddedCheckoutPage({ clientSecret });
        if (cancelled || !mountPoint.current) {
          checkout.destroy();
          return;
        }
        checkout.mount(mountPoint.current);
        setState('ready');
      } catch (error) {
        if (cancelled) return;
        setState(
          error instanceof CheckoutStartError && error.status === 409
            ? 'busy'
            : 'failed',
        );
      }
    })();
    return () => {
      cancelled = true;
      checkout?.destroy();
    };
  }, [configUrl, attempt]);

  return (
    <section className="embedded-checkout" aria-label={t.label}>
      {state === 'loading' && <p role="status">{t.loading}</p>}
      {state === 'busy' && <Banner tone="info">{t.pending}</Banner>}
      {state === 'failed' && (
        <div role="alert" className="embedded-checkout-error">
          <p>{t.notStarted}</p>
          <Button
            type="button"
            onClick={() => {
              setState('loading');
              setAttempt((n) => n + 1);
            }}
          >
            {t.retry}
          </Button>
        </div>
      )}
      <div ref={mountPoint} hidden={state !== 'ready'} />
    </section>
  );
}
