import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ChildProcess } from 'node:child_process';
import { eq } from 'drizzle-orm';
import { serve } from '@hono/node-server';
import { chromium, type Browser } from '@playwright/test';
import Stripe from 'stripe';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkoutSessions,
  createDatabase,
  invoicePayments,
  migrate,
  type Database,
} from '@nennbox/adapter-postgres';
import { createStripePaymentProvider } from '@nennbox/adapter-stripe';
import {
  createRequestContext,
  organizationId,
  type RequestContext,
} from '@nennbox/core';
import { createProductApi } from './product.js';
import {
  completeThreeDSecure,
  listenSecret,
  payPage,
  payWithCard,
  removeSeeded,
  seedInvoice,
  startListener,
  testCards,
  type SeededInvoice,
} from './stripe-sandbox-support.js';

/**
 * Real Stripe sandbox, opt-in: runs only when STRIPE_SECRET_KEY (a test-mode key),
 * STRIPE_PUBLISHABLE_KEY and a test database are present; CI sets none of them and
 * skips it. `scripts/stripe-sandbox-test.sh` prepares everything. Nothing here prints
 * a key, a client secret or a Stripe event payload.
 */
const secretKey = process.env.STRIPE_SECRET_KEY;
const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
const databaseUrl = process.env.NENNBOX_TEST_DATABASE_URL;
const enabled = Boolean(secretKey && publishableKey && databaseUrl);

type Delivery = { type: string; status: number; body: unknown };

const until = async <T>(
  read: () => Promise<T | null | undefined | false>,
  what: string,
  timeoutMs = 60_000,
): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};

describe.skipIf(!enabled)(
  'Stripe sandbox: embedded checkout, webhook, refund',
  { timeout: 240_000 },
  () => {
    let db: Database;
    let endDb: () => Promise<void>;
    let server: Server;
    let origin: string;
    let listener: ChildProcess;
    let browser: Browser;
    let stripe: Stripe;
    let paymentPage: { html: string } = { html: '' };
    const deliveries: Delivery[] = [];
    const seeded: SeededInvoice[] = [];
    const openSessions: string[] = [];
    let fetchApp: (request: Request) => Response | Promise<Response>;

    beforeAll(async () => {
      if (!secretKey!.startsWith('sk_test_'))
        throw new Error('The sandbox test only runs with a test-mode key');
      await migrate(databaseUrl!);
      await runMigrations({ connectionString: databaseUrl! });
      const created = await createDatabase(databaseUrl!);
      db = created.db;
      endDb = () => created.pool.end();
      stripe = new Stripe(secretKey!);
      const webhookSecret = await listenSecret(secretKey!);

      const resolveContext =
        (kind: 'public' | 'member') =>
        async (request: Request): Promise<RequestContext | null> => {
          const tenant = request.headers.get('x-test-tenant');
          if (!tenant) return null;
          const user = request.headers.get('x-test-user');
          // Members get their permissions from the stored role, like in production.
          if (kind === 'member' && !user) return null;
          return createRequestContext({
            deploymentMode: 'cloud',
            organizationId: organizationId(tenant),
            ...(kind === 'member'
              ? { subject: { issuer: 'sandbox', subject: user! } }
              : {}),
            permissions: new Set(),
            capabilities: new Set(),
            correlationId: crypto.randomUUID(),
          });
        };
      const baseOrigin = async () => origin;
      const app = createProductApi({
        db,
        edition: {
          deploymentMode: 'cloud',
          contexts: {
            public: resolveContext('public'),
            member: resolveContext('member'),
          },
        },
        canonicalOrigin: baseOrigin,
        paymentReturnOrigin: baseOrigin,
        paymentProvider: createStripePaymentProvider({
          secretKey: secretKey!,
          webhookSecret,
          publishableKey: publishableKey!,
        }),
      });
      fetchApp = async (request) => {
        const url = new URL(request.url);
        if (url.pathname === '/__pay')
          return new Response(paymentPage.html, {
            headers: { 'content-type': 'text/html' },
          });
        // The payer is sent back to the form; what the page shows is not under test here.
        if (url.pathname.startsWith('/events/'))
          return new Response('<title>return</title>', {
            headers: { 'content-type': 'text/html' },
          });
        if (url.pathname !== '/webhooks/stripe') return app.fetch(request);
        const raw = await request.clone().text();
        const response = await app.fetch(request);
        deliveries.push({
          type: (JSON.parse(raw) as { type: string }).type,
          status: response.status,
          body: await response
            .clone()
            .json()
            .catch(() => null),
        });
        return response;
      };
      server = serve({
        fetch: (request) => fetchApp(request),
        port: 0,
        hostname: '127.0.0.1',
      }) as unknown as Server;
      await new Promise<void>((resolve) =>
        server.listening ? resolve() : server.once('listening', resolve),
      );
      origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      listener = await startListener(secretKey!, `${origin}/webhooks/stripe`);
      browser = await chromium.launch();
    });

    afterAll(async () => {
      await browser?.close();
      listener?.kill();
      await new Promise<void>((resolve) =>
        server ? server.close(() => resolve()) : resolve(),
      );
      for (const id of openSessions)
        await stripe?.checkout.sessions.expire(id).catch(() => undefined);
      if (db)
        await removeSeeded(
          db,
          seeded.map((item) => item.organizationId),
        );
      await endDb?.();
    });

    const api = (
      item: SeededInvoice,
      method: string,
      path: string,
      options: { body?: unknown; user?: string } = {},
    ) =>
      fetch(`${origin}${path}`, {
        method,
        headers: {
          'x-test-tenant': item.organizationId,
          ...(options.user ? { 'x-test-user': options.user } : {}),
          ...(options.body === undefined
            ? {}
            : { 'content-type': 'application/json' }),
        },
        ...(options.body === undefined
          ? {}
          : { body: JSON.stringify(options.body) }),
      });

    const startCheckout = async (item: SeededInvoice) => {
      const response = await api(
        item,
        'POST',
        `/public/organizations/${item.organizationId}/invoices/${item.invoiceId}/checkout`,
      );
      expect(response.status).toBe(201);
      const { clientSecret } = (await response.json()) as {
        clientSecret: string;
      };
      expect(clientSecret).toMatch(/^cs_test_.+_secret_/);
      const sessionId = clientSecret.split('_secret_')[0]!;
      openSessions.push(sessionId);
      return { clientSecret, sessionId };
    };

    const newInvoice = async (methods: readonly string[] = []) => {
      const item = await seedInvoice(db, methods);
      seeded.push(item);
      return item;
    };

    const payInBrowser = async (
      clientSecret: string,
      card: string,
      afterSubmit?: (page: import('@playwright/test').Page) => Promise<void>,
    ) => {
      paymentPage = { html: payPage(publishableKey!, clientSecret) };
      const context = await browser.newContext({ locale: 'en-US' });
      const page = await context.newPage();
      try {
        await page.goto(`${origin}/__pay`);
        await payWithCard(page, card);
        await afterSubmit?.(page);
        return page;
      } finally {
        // Callers inspect the page before it closes through `afterSubmit`.
        await context.close();
      }
    };

    const ledger = (item: SeededInvoice) =>
      db
        .select()
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, item.invoiceId));

    const delivered = (type: string, from = 0) =>
      deliveries.slice(from).find((entry) => entry.type === type);

    it('opens an embedded checkout page; without a restriction no payment method list is sent', async () => {
      const item = await newInvoice();
      const { sessionId } = await startCheckout(item);
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      expect(session).toMatchObject({
        ui_mode: 'embedded_page',
        status: 'open',
        amount_total: 4200,
        currency: 'eur',
        metadata: {
          organizationId: item.organizationId,
          invoiceId: item.invoiceId,
        },
      });
      // Dynamic payment methods: Stripe resolves the list from the dashboard.
      expect(session.payment_method_types).toContain('card');
      expect(session.payment_method_types).not.toContain('sepa_debit');
      expect(session.excluded_payment_method_types).toContain('sepa_debit');

      const again = await startCheckout(item);
      expect(again.sessionId).toBe(sessionId);
      const [row] = await db
        .select()
        .from(checkoutSessions)
        .where(eq(checkoutSessions.invoiceId, item.invoiceId));
      expect(row).toMatchObject({
        providerSessionId: sessionId,
        status: 'checkout_pending',
        amountCents: 4200,
      });
    });

    it('limits the checkout to the methods the organizer chose', async () => {
      const item = await newInvoice(['card']);
      const { sessionId } = await startCheckout(item);
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      expect(session.payment_method_types).toEqual(['card']);
    });

    it('books a card payment from the signed webhook, then a partial refund, and acknowledges charge.refunded', async () => {
      const item = await newInvoice();
      const { clientSecret, sessionId } = await startCheckout(item);
      const before = deliveries.length;
      await payInBrowser(clientSecret, testCards.success, async (page) => {
        await page.waitForURL(/payment=return/, { timeout: 90_000 });
      });

      const completed = await until(
        async () => delivered('checkout.session.completed', before),
        'checkout.session.completed delivery',
      );
      expect(completed.status).toBe(200);
      expect(completed.body).toMatchObject({ received: true });
      const [payment] = await until(async () => {
        const rows = await ledger(item);
        return rows.length ? rows : null;
      }, 'ledger entry');
      expect(payment).toMatchObject({
        amountCents: 4200,
        method: 'online',
      });
      expect(payment!.providerPaymentId).toMatch(/^pi_/);
      const status = await (
        await api(
          item,
          'GET',
          `/public/organizations/${item.organizationId}/invoices/${item.invoiceId}/payment-status`,
        )
      ).json();
      expect(status).toMatchObject({ status: 'paid', paidCents: 4200 });
      expect(
        (
          await db
            .select()
            .from(checkoutSessions)
            .where(eq(checkoutSessions.providerSessionId, sessionId))
        )[0]?.status,
      ).toBe('paid');

      // Only a role with the payment permission may refund: the cashier may, the office may not.
      const refundBody = {
        providerPaymentId: payment!.providerPaymentId,
        amountCents: 1000,
        reason: 'Sandbox partial refund',
        idempotencyKey: crypto.randomUUID(),
      };
      expect(
        (
          await api(item, 'POST', `/admin/invoices/${item.invoiceId}/refunds`, {
            body: refundBody,
            user: item.users.office,
          })
        ).status,
      ).toBe(403);
      const refunded = deliveries.length;
      const refund = await api(
        item,
        'POST',
        `/admin/invoices/${item.invoiceId}/refunds`,
        { body: refundBody, user: item.users.cashier },
      );
      expect(refund.status).toBe(201);
      const { refundId } = (await refund.json()) as { refundId: string };

      const event = await until(
        async () => delivered('charge.refunded', refunded),
        'charge.refunded delivery',
      );
      // Authentic, acknowledged, and not booked a second time: NENNBOX recorded
      // the refund itself when it asked Stripe for it.
      expect(event.status).toBe(200);
      expect(event.body).toMatchObject({ received: true, ignored: true });
      const rows = await ledger(item);
      expect(rows.map((row) => row.amountCents).sort((a, b) => a - b)).toEqual([
        -1000, 4200,
      ]);
      expect(rows.find((row) => row.amountCents < 0)?.providerRefundId).toBe(
        refundId,
      );
      const stripeRefunds = await stripe.refunds.list({
        payment_intent: payment!.providerPaymentId!,
      });
      expect(stripeRefunds.data).toHaveLength(1);
      expect(stripeRefunds.data[0]).toMatchObject({
        id: refundId,
        amount: 1000,
      });
    });

    it('shows a declined card in the checkout and books nothing', async () => {
      const item = await newInvoice();
      const { clientSecret, sessionId } = await startCheckout(item);
      const before = deliveries.length;
      await payInBrowser(clientSecret, testCards.declined, async (page) => {
        await page
          .frameLocator('iframe[src*="embedded-checkout-inner"]')
          .getByText(/declined/i)
          .first()
          .waitFor({ state: 'visible', timeout: 60_000 });
        expect(page.url()).not.toContain('payment=return');
      });
      expect(await ledger(item)).toHaveLength(0);
      expect(delivered('checkout.session.completed', before)).toBeUndefined();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      expect(session).toMatchObject({
        status: 'open',
        payment_status: 'unpaid',
      });
    });

    it('books a payment that needed 3-D Secure after the cardholder authenticated', async () => {
      const item = await newInvoice();
      const { clientSecret } = await startCheckout(item);
      const before = deliveries.length;
      await payInBrowser(clientSecret, testCards.threeDSecure, async (page) => {
        await completeThreeDSecure(page);
        await page.waitForURL(/payment=return/, { timeout: 90_000 });
      });
      await until(
        async () => delivered('checkout.session.completed', before),
        'checkout.session.completed delivery',
      );
      const rows = await until(async () => {
        const found = await ledger(item);
        return found.length ? found : null;
      }, 'ledger entry');
      expect(rows[0]).toMatchObject({ amountCents: 4200, method: 'online' });
    });
  },
);
