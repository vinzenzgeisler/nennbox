import { describe, expect, it } from 'vitest';
import { organizationId } from '@nennbox/core';
import { createStripePaymentProvider } from './index.js';

const apiBaseUrl = process.env.STRIPE_MOCK_URL;
describe.skipIf(!apiBaseUrl)('Stripe mock checkout', () => {
  it('sends an embedded checkout request that passes the Stripe API validation', async () => {
    const provider = createStripePaymentProvider({
      secretKey: ['sk', 'test', 'x'.repeat(24)].join('_'),
      webhookSecret: 'whsec_test_fixture',
      publishableKey: ['pk', 'test', 'x'.repeat(24)].join('_'),
      apiBaseUrl: apiBaseUrl!,
    });
    // stripe-mock answers with an example object that has no client secret, so
    // the adapter reports exactly that. What this proves is that the request
    // (`ui_mode: embedded_page`, `return_url`, line items) passes Stripe's
    // OpenAPI validation; the secret itself is covered by the sandbox test.
    await expect(
      provider.createCheckoutSession({
        organizationId: organizationId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        invoiceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        idempotencyKey: 'checkout:invoice-fixture:4200',
        amountCents: 4200,
        currency: 'EUR',
        description: 'Nennung Rallye',
        returnUrl:
          'https://community.example.test/events/rallye/register?payment=return',
        paymentMethods: [],
      }),
    ).rejects.toThrow('client secret');
    await expect(
      provider.expireCheckoutSession({
        organizationId: organizationId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        sessionId: 'cs_test_mock',
      }),
    ).resolves.toBe('expired');
    await expect(
      provider.refund({
        idempotencyKey: '00000000-0000-4000-8000-000000000001',
        organizationId: organizationId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        invoiceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        paymentId: 'pi_browser_simulated',
        amountCents: 1000,
        reason: 'Integration test refund',
      }),
    ).resolves.toMatchObject({ id: expect.stringMatching(/^re_/) });
  });
});
