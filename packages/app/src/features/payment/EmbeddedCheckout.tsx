// The pure entry keeps Stripe.js lazy: no provider request before payment opens.
import { loadStripe } from '@stripe/stripe-js/pure';
import type {
  StripeCheckoutLoadActionsSuccess,
  StripeExpressCheckoutElementConfirmEvent,
  StripeCheckoutSession,
} from '@stripe/stripe-js';
import { useEffect, useRef, useState } from 'react';
import {
  AppButton,
  RegistrationDetails,
  RegistrationDetail,
  RegistrationButton,
  RegistrationCard,
  RegistrationNotice,
  Stack,
} from '@nennbox/ui';
import { checkoutCopy } from './checkoutCopy.js';
import { checkoutAppearance } from './checkoutAppearance.js';

export type CheckoutStartResult =
  string | { clientSecret: string; dueAt?: string | null };

export class CheckoutStartError extends Error {
  constructor(readonly status: number) {
    super('Checkout could not be started');
  }
}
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

/** Session-based Elements only. Return destination and amount remain server-owned. */
export function EmbeddedCheckout({
  configUrl,
  startCheckout,
  locale,
  summary,
}: {
  configUrl: string;
  startCheckout: () => Promise<CheckoutStartResult>;
  locale: 'de' | 'en';
  /** Already authorized page context; never extra personal data from a public status endpoint. */
  summary?: React.ReactNode;
}) {
  const t = checkoutCopy[locale];
  const mountPoint = useRef<HTMLDivElement>(null);
  const walletPoint = useRef<HTMLDivElement>(null);
  const start = useRef(startCheckout);
  const actions = useRef<StripeCheckoutLoadActionsSuccess | null>(null);
  const confirming = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<
    'loading' | 'ready' | 'failed' | 'busy' | 'processing'
  >('loading');
  const [error, setError] = useState('');
  const [wallets, setWallets] = useState(false);
  const [dueAt, setDueAt] = useState<string | null>(null);
  const [session, setSession] = useState<StripeCheckoutSession | null>(null);
  useEffect(() => {
    start.current = startCheckout;
  });
  useEffect(() => {
    let cancelled = false;
    const elements: { destroy: () => void }[] = [];
    actions.current = null;
    confirming.current = false;
    const confirm = async (
      event?: StripeExpressCheckoutElementConfirmEvent,
    ) => {
      if (cancelled || confirming.current || !actions.current) return;
      confirming.current = true;
      setState('processing');
      setError('');
      try {
        const result = await actions.current.confirm(
          event ? { expressCheckoutConfirmEvent: event } : undefined,
        );
        if (cancelled) return;
        if (result.type === 'error') {
          setError(result.error.message || t.failed);
          setState('ready');
          confirming.current = false;
        }
        // Success stays locked while Stripe redirects to the canonical server return_url.
      } catch {
        if (cancelled) return;
        setError(t.failed);
        setState('ready');
        confirming.current = false;
      }
    };
    submit.current = () => {
      void confirm();
    };
    void (async () => {
      try {
        const [result, config] = await Promise.all([
          start.current(),
          loadClientConfig(configUrl),
        ]);
        const clientSecret =
          typeof result === 'string' ? result : result.clientSecret;
        if (!cancelled)
          setDueAt(typeof result === 'string' ? null : (result.dueAt ?? null));
        if (cancelled) return;
        const stripe = await loadStripe(config.publishableKey, {
          locale,
          ...(config.accountId ? { stripeAccount: config.accountId } : {}),
        });
        if (cancelled) return;
        if (!stripe || !mountPoint.current || !walletPoint.current)
          throw new Error('Stripe.js unavailable');
        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret,
          elementsOptions: checkoutAppearance(mountPoint.current),
        });
        const loaded = await checkout.loadActions();
        if (cancelled) return;
        if (loaded.type === 'error') throw new Error('Checkout unavailable');
        actions.current = loaded.actions;
        setSession(loaded.actions.getSession());
        checkout.on('change', (next) => {
          if (!cancelled) setSession(next);
        });
        const payment = checkout.createPaymentElement({
          layout: 'accordion',
          wallets: { applePay: 'never', googlePay: 'never' },
        });
        elements.push(payment);
        payment.on('ready', () => {
          if (!cancelled) setState('ready');
        });
        payment.on('loaderror', () => {
          if (!cancelled) setState('failed');
        });
        payment.mount(mountPoint.current);
        const express = checkout.createExpressCheckoutElement({
          paymentMethods: {
            link: 'never',
            applePay: 'auto',
            googlePay: 'auto',
            paypal: 'never',
            amazonPay: 'never',
            klarna: 'never',
          },
          buttonHeight: 44,
          buttonTheme: { applePay: 'black', googlePay: 'black' },
          buttonType: { applePay: 'buy', googlePay: 'pay' },
          layout: { maxColumns: 2, maxRows: 1 },
          paymentMethodOrder: ['apple_pay', 'google_pay'],
        });
        elements.push(express);
        express.on('ready', ({ availablePaymentMethods }) => {
          if (!cancelled)
            setWallets(
              Boolean(
                availablePaymentMethods?.applePay ||
                availablePaymentMethods?.googlePay,
              ),
            );
        });
        express.on('confirm', (event) => {
          void confirm(event);
        });
        express.mount(walletPoint.current);
      } catch (reason) {
        if (cancelled) return;
        setState(
          reason instanceof CheckoutStartError && reason.status === 409
            ? 'busy'
            : 'failed',
        );
      }
    })();
    return () => {
      cancelled = true;
      actions.current = null;
      elements.forEach((element) => element.destroy());
    };
  }, [configUrl, attempt, t, locale]);
  const submit = useRef<() => void>(() => {});
  const visible = state === 'ready' || state === 'processing';
  return (
    <RegistrationCard title={t.label} description={t.secure}>
      <Stack gap={4}>
        <RegistrationDetails label={t.label}>
          {session && (
            <RegistrationDetail label={t.event}>
              <p>{session.lineItems.map((item) => item.name).join(', ')}</p>
            </RegistrationDetail>
          )}
          {summary}
          {session?.email && (
            <RegistrationDetail label={t.contact}>
              <p>{session.email}</p>
            </RegistrationDetail>
          )}
          {session && (
            <RegistrationDetail label={t.amount}>
              <p>
                <strong>{session.total.total.amount}</strong>
              </p>
            </RegistrationDetail>
          )}
          {dueAt && (
            <RegistrationDetail label={t.due}>
              <p>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                }).format(new Date(dueAt))}
              </p>
            </RegistrationDetail>
          )}
        </RegistrationDetails>
        {state === 'loading' && <p role="status">{t.loading}</p>}
        {state === 'busy' && (
          <RegistrationNotice tone="info">{t.pending}</RegistrationNotice>
        )}
        {state === 'failed' && (
          <RegistrationNotice tone="error" announce>
            <p>{t.notStarted}</p>
            <RegistrationButton
              tone="ghost"
              onClick={() => {
                setError('');
                setSession(null);
                setWallets(false);
                setState('loading');
                setAttempt((n) => n + 1);
              }}
            >
              {t.retry}
            </RegistrationButton>
          </RegistrationNotice>
        )}
        <div ref={walletPoint} hidden={!visible || !wallets} />
        <div ref={mountPoint} hidden={state === 'failed' || state === 'busy'} />
        {error && (
          <RegistrationNotice tone="error" announce>
            {error}
          </RegistrationNotice>
        )}
        {visible && (
          <>
            <AppButton
              appearance="registration"
              tone="primary"
              disabled={state === 'processing' || !session?.canConfirm}
              aria-busy={state === 'processing'}
              onClick={() => submit.current()}
            >
              {state === 'processing' ? t.processing : t.pay}
            </AppButton>
            <p role={state === 'processing' ? 'status' : undefined}>{t.next}</p>
          </>
        )}
      </Stack>
    </RegistrationCard>
  );
}
