import { createServer } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { organizationId } from '@nennbox/core';
import type { CheckoutSessionRequest } from '@nennbox/core';
import { createStripePaymentProvider, STRIPE_API_VERSION } from './index.js';

const organization = organizationId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const baseRequest: CheckoutSessionRequest = {
  organizationId: organization,
  invoiceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  idempotencyKey: 'expiry-fixture',
  amountCents: 4200,
  currency: 'EUR',
  description: 'Test',
  customerEmail: 'driver@example.com',
  returnUrl: 'https://test.example/return?payment=return',
  paymentMethods: ['card'],
};

/** Runs a throwaway Stripe look-alike and records what the SDK sent. */
async function withStripe<T>(
  answer: (body: URLSearchParams, path: string) => unknown,
  run: (
    provider: ReturnType<typeof createStripePaymentProvider>,
    sent: { bodies: URLSearchParams[]; headers: IncomingHttpHeaders[] },
  ) => Promise<T>,
): Promise<T> {
  const sent = {
    bodies: [] as URLSearchParams[],
    headers: [] as IncomingHttpHeaders[],
  };
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += String(chunk);
    const params = new URLSearchParams(body);
    sent.bodies.push(params);
    sent.headers.push(request.headers);
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(answer(params, request.url ?? '')));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address() as { port: number };
    return await run(
      createStripePaymentProvider({
        secretKey: 'sk_test_fixture',
        webhookSecret: 'whsec_fixture',
        publishableKey: ['pk', 'test', 'fixture'].join('_'),
        apiBaseUrl: `http://127.0.0.1:${port}`,
      }),
      sent,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

const embeddedSession = (body: URLSearchParams) => ({
  id: 'cs_embedded',
  client_secret: 'cs_embedded_secret_fixture',
  expires_at: Number(body.get('expires_at')),
});

describe('Elements checkout request', () => {
  it.each([30, 60, 1440])(
    'preserves the configured %i-minute lifetime',
    async (minutes) => {
      const deadline = new Date(Date.now() + minutes * 60_000).toISOString();
      await withStripe(embeddedSession, async (provider, sent) => {
        await provider.createCheckoutSession({
          ...baseRequest,
          expiresAt: deadline,
        });
        expect(
          Number(sent.bodies[0]!.get('expires_at')),
        ).toBeGreaterThanOrEqual(Math.floor(Date.parse(deadline) / 1000));
        expect(Number(sent.bodies[0]!.get('expires_at'))).toBeLessThanOrEqual(
          Math.floor(Date.parse(deadline) / 1000) + 2,
        );
      });
    },
  );
  it('omits absent email and clamps a legacy deadline to Stripe minimum', async () => {
    const request = { ...baseRequest };
    Reflect.deleteProperty(request, 'customerEmail');
    await withStripe(embeddedSession, async (provider, sent) => {
      await provider.createCheckoutSession({
        ...request,
        expiresAt: new Date().toISOString(),
      });
      expect(sent.bodies[0]!.has('customer_email')).toBe(false);
      expect(Number(sent.bodies[0]!.get('expires_at'))).toBeGreaterThanOrEqual(
        Math.floor(Date.now() / 1000) + 1799,
      );
    });
  });
  it('sends the configured checkout deadline to Stripe, including its minimum thirty-minute window', async () => {
    const deadline = new Date(Date.now() + 90 * 60_000).toISOString();
    await withStripe(embeddedSession, async (provider, sent) => {
      const session = await provider.createCheckoutSession({
        ...baseRequest,
        expiresAt: deadline,
      });
      expect(Number(sent.bodies[0]!.get('expires_at'))).toBe(
        Math.floor(Date.parse(deadline) / 1000),
      );
      expect(Date.parse(session.expiresAt!)).toBeGreaterThan(
        Date.now() + 89 * 60_000,
      );
    });
  });

  it('opens an embedded page with a return URL and hands out the client secret', async () => {
    await withStripe(embeddedSession, async (provider, sent) => {
      await expect(
        provider.createCheckoutSession(baseRequest),
      ).resolves.toMatchObject({
        id: 'cs_embedded',
        clientSecret: 'cs_embedded_secret_fixture',
      });
      const body = sent.bodies[0]!;
      expect(body.get('ui_mode')).toBe('elements');
      expect(body.get('customer_email')).toBe(baseRequest.customerEmail);
      expect(body.get('return_url')).toBe(baseRequest.returnUrl);
      expect(body.has('success_url')).toBe(false);
      expect(body.has('cancel_url')).toBe(false);
    });
  });

  it('sends every request against the pinned API version', async () => {
    await withStripe(embeddedSession, async (provider, sent) => {
      await provider.createCheckoutSession(baseRequest);
      expect(sent.headers[0]!['stripe-version']).toBe(STRIPE_API_VERSION);
    });
  });

  it('restricts the methods only when the organizer chose some', async () => {
    await withStripe(embeddedSession, async (provider, sent) => {
      await provider.createCheckoutSession({
        ...baseRequest,
        paymentMethods: ['card', 'paypal'],
      });
      await provider.createCheckoutSession({
        ...baseRequest,
        idempotencyKey: 'unrestricted',
        paymentMethods: [],
      });
      expect([
        sent.bodies[0]!.get('payment_method_types[0]'),
        sent.bodies[0]!.get('payment_method_types[1]'),
      ]).toEqual(['card', 'paypal']);
      expect(sent.bodies[1]!.has('payment_method_types[0]')).toBe(false);
      expect(
        [...sent.bodies[1]!.entries()]
          .filter(([key]) => key.startsWith('excluded_payment_method_types['))
          .map(([, value]) => value),
      ).toEqual([
        'acss_debit',
        'au_becs_debit',
        'bacs_debit',
        'nz_bank_account',
        'sepa_debit',
        'us_bank_account',
        'payto',
      ]);
      // The Stripe API rejects `link` as an excluded type (verified against the
      // sandbox); Link is refused on the returned Session instead (next test).
      expect(sent.bodies[0]!.has('excluded_payment_method_types[0]')).toBe(
        false,
      );
    });
  });

  it('refuses and expires a Session that offers Link', async () => {
    const paths: string[] = [];
    await withStripe(
      (body, path) => {
        paths.push(path);
        return path.endsWith('/expire')
          ? { id: 'cs_link', status: 'expired' }
          : {
              ...embeddedSession(body),
              id: 'cs_link',
              payment_method_types: ['card', 'link'],
            };
      },
      async (provider) => {
        await expect(
          provider.createCheckoutSession({
            ...baseRequest,
            paymentMethods: [],
          }),
        ).rejects.toThrow(/offers Link/);
      },
    );
    expect(paths.at(-1)).toBe('/v1/checkout/sessions/cs_link/expire');
  });

  it('fails when Stripe returns no client secret', async () => {
    await withStripe(
      () => ({ id: 'cs_hosted', url: 'https://checkout.test/x' }),
      async (provider) => {
        await expect(
          provider.createCheckoutSession(baseRequest),
        ).rejects.toThrow(/client secret/);
      },
    );
  });
});

describe('resuming a checkout', () => {
  it('returns the client secret of a session that is still open', async () => {
    await withStripe(
      () => ({
        id: 'cs_open',
        status: 'open',
        ui_mode: 'elements',
        payment_method_types: ['card'],
        client_secret: 'secret_open',
      }),
      async (provider) => {
        await expect(
          provider.resumeCheckoutSession({
            organizationId: organization,
            sessionId: 'cs_open',
          }),
        ).resolves.toEqual({ clientSecret: 'secret_open' });
      },
    );
  });

  it.each([
    [
      'old embedded page',
      {
        status: 'open',
        ui_mode: 'embedded_page',
        client_secret: 's',
        payment_method_types: ['card'],
      },
    ],
    [
      'Link enabled',
      {
        status: 'open',
        ui_mode: 'elements',
        client_secret: 's',
        payment_method_types: ['card', 'link'],
      },
    ],
    [
      'legacy checkout allowing direct debit',
      {
        id: 'cs_x',
        status: 'open',
        ui_mode: 'elements',
        client_secret: 's',
        payment_method_types: ['card', 'sepa_debit'],
      },
    ],
    ['finished', { id: 'cs_x', status: 'complete', client_secret: 's' }],
    ['expired', { id: 'cs_x', status: 'expired', client_secret: 's' }],
    [
      'hosted by an earlier version',
      { id: 'cs_x', status: 'open', client_secret: null },
    ],
  ])('returns nothing for a session that is %s', async (_name, session) => {
    await withStripe(
      () => session,
      async (provider) => {
        await expect(
          provider.resumeCheckoutSession({
            organizationId: organization,
            sessionId: 'cs_x',
          }),
        ).resolves.toBeNull();
      },
    );
  });
});
