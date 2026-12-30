import { describe, expect, it } from 'vitest';
import { organizationId } from '@nennbox/core';
import { createStripePaymentProvider } from './index.js';

/**
 * Real Stripe sandbox, opt-in: runs only with a test-mode STRIPE_SECRET_KEY and
 * STRIPE_PUBLISHABLE_KEY in the environment; CI sets none and skips it. It only
 * creates and immediately expires Sessions, nothing is paid. stripe-mock cannot
 * stand in for this: it does not know the live API's per-field rules.
 * Nothing here prints a key or a client secret.
 */
const secretKey = process.env.STRIPE_SECRET_KEY;
const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
const enabled = Boolean(secretKey?.startsWith('sk_test_') && publishableKey);

describe.skipIf(!enabled)('Stripe sandbox Elements Session', () => {
  it.each([[[]], [['card']]] as const)(
    'accepts the Session request for methods %j and resumes it as Elements',
    async (paymentMethods) => {
      const provider = createStripePaymentProvider({
        secretKey: secretKey!,
        webhookSecret: 'whsec_test_fixture',
        publishableKey: publishableKey!,
      });
      const organization = organizationId(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      );
      const session = await provider.createCheckoutSession({
        organizationId: organization,
        invoiceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        idempotencyKey: `sandbox-elements-${Date.now()}-${paymentMethods.length}`,
        amountCents: 4200,
        currency: 'EUR',
        description: 'Nennung Rallye',
        customerEmail: 'driver@example.com',
        returnUrl: 'https://community.example.test/register?payment=return',
        paymentMethods: [...paymentMethods],
      });
      try {
        expect(session.clientSecret).toBeTruthy();
        await expect(
          provider.resumeCheckoutSession({
            organizationId: organization,
            sessionId: session.id,
          }),
        ).resolves.toEqual({ clientSecret: session.clientSecret });
      } finally {
        await provider.expireCheckoutSession({
          organizationId: organization,
          sessionId: session.id,
        });
      }
    },
  );
});
