import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { RefundRejectedError } from '@nennbox/core';
import Stripe from 'stripe';
import type {
  CheckoutClientConfig,
  CheckoutSessionExpiryRequest,
  CheckoutSessionRequest,
  CheckoutSessionResumeRequest,
  PaymentProvider,
  PaymentProviderEvent,
  PaymentRefundRequest,
} from '@nennbox/core';

/**
 * The Stripe API version every request and the webhook payloads are written
 * against. It equals the version the installed SDK ships with and is pinned on
 * purpose: the type only accepts the SDK's own version, so updating the SDK
 * fails the type check until this constant (and docs/architecture/payments.md)
 * is reviewed together with the SDK changelog.
 */
export const STRIPE_API_VERSION: Stripe.LatestApiVersion = '2026-08-26.dahlia';

// Debit mandates are not offered, including through dynamic payment methods.
const debitMethods = [
  'acss_debit',
  'au_becs_debit',
  'bacs_debit',
  'nz_bank_account',
  'sepa_debit',
  'us_bank_account',
  'payto',
] as const;

export interface StripePaymentProviderOptions {
  readonly secretKey: string;
  readonly webhookSecret: string;
  /** Publishable key for the browser (`pk_test_…` / `pk_live_…`); never a secret. */
  readonly publishableKey: string;
  /** Optional local stripe-mock endpoint; never set in production. */
  readonly apiBaseUrl?: string;
}

/**
 * Community adapter: one Stripe account, configured through the deployment's own
 * keys. Cloud supplies an account-aware implementation of the same core port
 * (docs/architecture/payments.md); this one refuses events of connected accounts.
 */
export function createStripePaymentProvider(
  options: StripePaymentProviderOptions,
): PaymentProvider {
  const base = options.apiBaseUrl ? new URL(options.apiBaseUrl) : null;
  if (base && !['http:', 'https:'].includes(base.protocol))
    throw new Error('Invalid Stripe API base URL');
  if (!/^pk_(test|live)_/.test(options.publishableKey))
    throw new Error('Invalid Stripe publishable key');
  const stripe = new Stripe(options.secretKey, {
    apiVersion: STRIPE_API_VERSION,
    ...(base
      ? {
          host: base.hostname,
          port: base.port || (base.protocol === 'https:' ? 443 : 80),
          protocol: base.protocol.slice(0, -1) as 'http' | 'https',
        }
      : {}),
  });
  const clientConfig: CheckoutClientConfig = {
    publishableKey: options.publishableKey,
    mode: options.publishableKey.startsWith('pk_live_') ? 'live' : 'test',
  };
  return {
    async createCheckoutSession(request: CheckoutSessionRequest) {
      const session = await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          ui_mode: 'elements',
          ...(request.customerEmail
            ? { customer_email: request.customerEmail }
            : {}),
          return_url: request.returnUrl,
          ...(request.expiresAt
            ? {
                expires_at: Math.max(
                  Math.ceil(Date.now() / 1000) + 1800,
                  Math.floor(Date.parse(request.expiresAt) / 1000),
                ),
              }
            : {}),
          client_reference_id: request.invoiceId,
          metadata: {
            organizationId: request.organizationId,
            invoiceId: request.invoiceId,
          },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: request.currency.toLowerCase(),
                unit_amount: request.amountCents,
                product_data: { name: request.description },
              },
            },
          ],
          // Without a restriction by the organizer no list is sent and the
          // methods enabled in the Stripe dashboard decide (dynamic payment
          // methods). Stripe cannot exclude `link` here (the API rejects it as
          // an excluded type); a Session that offers Link is refused below.
          ...(request.paymentMethods.length > 0
            ? { payment_method_types: [...request.paymentMethods] }
            : { excluded_payment_method_types: [...debitMethods] }),
        },
        { idempotencyKey: request.idempotencyKey },
      );
      if (session.payment_method_types?.includes('link')) {
        // Link is off by policy. Fail closed: never hand out a Session that
        // would show the Link prompt; the Link setting in the dashboard is wrong.
        await stripe.checkout.sessions.expire(session.id).catch(() => null);
        throw new Error(
          'Stripe Checkout Session offers Link; disable Link in the Stripe payment method settings',
        );
      }
      if (!session.client_secret)
        throw new Error('Stripe did not return a checkout client secret');
      return {
        id: session.id,
        clientSecret: session.client_secret,
        expiresAt: session.expires_at
          ? new Date(session.expires_at * 1000).toISOString()
          : null,
      };
    },
    async resumeCheckoutSession(request: CheckoutSessionResumeRequest) {
      const session = await stripe.checkout.sessions.retrieve(
        request.sessionId,
      );
      // Incompatible modes use the existing safe expire-before-replace path.
      return session.status === 'open' &&
        session.ui_mode === 'elements' &&
        Boolean(session.payment_method_types?.length) &&
        !session.payment_method_types?.includes('link') &&
        session.client_secret &&
        !session.payment_method_types?.some((method) =>
          debitMethods.some((debit) => debit === method),
        )
        ? { clientSecret: session.client_secret }
        : null;
    },
    checkoutClientConfig: () => clientConfig,
    async expireCheckoutSession(request: CheckoutSessionExpiryRequest) {
      try {
        await stripe.checkout.sessions.expire(request.sessionId);
        return 'expired' as const;
      } catch (error) {
        // Stripe refuses to expire a session that is already expired or completed.
        // Telling them apart decides whether a replacement may be created at all.
        const session = await stripe.checkout.sessions
          .retrieve(request.sessionId)
          .catch(() => null);
        if (session?.status === 'expired') return 'expired' as const;
        if (session?.status === 'complete') return 'completed' as const;
        throw error;
      }
    },
    async verifyWebhook(
      rawBody: string,
      signature: string,
    ): Promise<PaymentProviderEvent | null> {
      const event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        options.webhookSecret,
      );
      if (event.account)
        throw new Error('Connected-account events are not accepted');
      if (
        event.type === 'checkout.session.completed' ||
        event.type === 'checkout.session.async_payment_succeeded'
      ) {
        const session = event.data.object;
        // Asynchronous methods (enabled in the Stripe dashboard) complete the
        // checkout first and confirm the money later (async_payment_succeeded
        // or _failed); nothing to apply until then.
        if (session.payment_status !== 'paid') return null;
        const metadata = session.metadata;
        if (
          !metadata?.organizationId ||
          !metadata.invoiceId ||
          typeof session.payment_intent !== 'string'
        )
          throw new Error('Checkout metadata is incomplete');
        return {
          id: event.id,
          organizationId:
            metadata.organizationId as PaymentProviderEvent['organizationId'],
          invoiceId: metadata.invoiceId,
          sessionId: session.id,
          type: 'succeeded',
          amountCents: session.amount_total ?? 0,
          currency: session.currency ?? 'eur',
          paymentId: session.payment_intent,
        };
      }
      if (
        event.type === 'checkout.session.expired' ||
        event.type === 'checkout.session.async_payment_failed'
      ) {
        const object = event.data.object;
        const metadata = object.metadata;
        if (!metadata?.organizationId || !metadata.invoiceId)
          throw new Error('Payment metadata is incomplete');
        return {
          id: event.id,
          organizationId:
            metadata.organizationId as PaymentProviderEvent['organizationId'],
          invoiceId: metadata.invoiceId,
          sessionId: object.id,
          type:
            event.type === 'checkout.session.expired' ? 'expired' : 'failed',
          amountCents: object.amount_total ?? 0,
          currency: object.currency ?? 'eur',
          paymentId:
            'payment_intent' in object &&
            typeof object.payment_intent === 'string'
              ? object.payment_intent
              : object.id,
        };
      }
      return null;
    },
    async refund(request: PaymentRefundRequest) {
      // Stripe may forget an idempotency key after 24 hours. The operation marker
      // on the refund itself survives that cache and protects delayed workers.
      const operation = createHash('sha256')
        .update(request.idempotencyKey)
        .digest('hex');
      for await (const existing of stripe.refunds.list({
        payment_intent: request.paymentId,
        limit: 100,
      })) {
        if (
          existing.metadata?.operation !== operation ||
          existing.metadata.organizationId !== request.organizationId ||
          existing.metadata.invoiceId !== request.invoiceId
        )
          continue;
        if (existing.amount !== request.amountCents)
          throw new Error('Refund requires reconciliation');
        if (existing.status === 'failed' || existing.status === 'canceled')
          throw new RefundRejectedError();
        return { id: existing.id };
      }
      let refund;
      try {
        refund = await stripe.refunds.create(
          {
            payment_intent: request.paymentId,
            amount: request.amountCents,
            reason: 'requested_by_customer',
            metadata: {
              organizationId: request.organizationId,
              invoiceId: request.invoiceId,
              reason: request.reason,
              operation,
            },
          },
          {
            idempotencyKey: request.idempotencyKey,
          },
        );
      } catch (error) {
        // The matching refund of this operation was looked up above, so these
        // answers say the request itself can never succeed (for example the
        // charge was already refunded in the Stripe dashboard): nothing moved
        // and repeating it changes nothing. Everything else stays ambiguous.
        if (
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          error.code &&
          permanentRefundErrors.has(error.code)
        )
          throw new RefundRejectedError(error.code);
        throw error;
      }
      if (refund.status === 'failed' || refund.status === 'canceled')
        throw new RefundRejectedError();
      return { id: refund.id };
    },
  };
}

/** Stripe error codes of a refund request that is refused for good, not by a passing condition. */
const permanentRefundErrors: ReadonlySet<string> = new Set([
  'charge_already_refunded',
  'charge_disputed',
  'amount_too_large',
  'resource_missing',
  'payment_intent_unexpected_state',
]);

const secretNames = [
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PUBLISHABLE_KEY',
] as const;

/**
 * Stripe keys come from the environment or, when `<NAME>_FILE` is set, from
 * that file (Docker/systemd secrets), so they never need to sit in a unit file
 * or in the database. Both forms for one secret, an unreadable file and an empty
 * file are configuration errors; none of them silently disables online payment.
 */
export function resolveStripeSecretFiles(
  env: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const resolved = { ...env };
  for (const name of secretNames) {
    const file = env[`${name}_FILE`];
    if (!file) continue;
    if (env[name])
      throw new Error(`Invalid configuration variables: ${name}, ${name}_FILE`);
    let value: string;
    try {
      value = readFileSync(file, 'utf8').trim();
    } catch {
      throw new Error(`Invalid configuration variables: ${name}_FILE`);
    }
    if (!value)
      throw new Error(`Invalid configuration variables: ${name}_FILE`);
    resolved[name] = value;
  }
  return resolved;
}
