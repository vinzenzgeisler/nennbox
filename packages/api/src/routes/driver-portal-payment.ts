import { z } from 'zod';
import { createPaymentReceiptPdf } from '@nennbox/artifacts/pdf';
import type { ApiRoutesContext } from './context.js';
import {
  cancelInvoiceCheckout,
  createInvoiceCheckout,
  onlinePaymentConfigured,
} from './invoice-checkout.js';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import type { RequestContext } from '@nennbox/core';

type PortalAccess = { context: RequestContext; token: string } | null;

/** Pay-now for the signed-in driver; the invoice is resolved from the portal session, never the request. */
export function registerDriverPortalPaymentRoute(
  routes: ApiRoutesContext,
  portal: DriverPortalRepository,
  access: (request: Request) => Promise<PortalAccess>,
): void {
  const { app, deps, originGuard } = routes;
  app.get('/public/driver-portal/payment/receipts', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const current = await access(c.req.raw);
    if (!current) return c.json({ error: 'Not found' }, 404);
    const receipts = await portal.paymentReceipts(
      current.context,
      current.token,
    );
    return receipts
      ? c.json({ receipts })
      : c.json({ error: 'Not found' }, 404);
  });
  app.get(
    '/public/driver-portal/payment/receipts/:paymentId/pdf',
    async (c) => {
      c.header('Cache-Control', 'private, no-store');
      const current = await access(c.req.raw);
      const paymentId = c.req.param('paymentId');
      if (!current || !z.string().uuid().safeParse(paymentId).success)
        return c.json({ error: 'Not found' }, 404);
      const receipts = await portal.paymentReceipts(
        current.context,
        current.token,
      );
      // Same-tenant is insufficient: the ledger row must belong to this session's group AND event.
      if (!receipts?.some((receipt) => receipt.id === paymentId))
        return c.json({ error: 'Not found' }, 404);
      const data = await deps.paymentsArea.receipt(current.context, paymentId);
      if (!data) return c.json({ error: 'Not found' }, 404);
      const methodLabel =
        {
          manual: 'Überweisung',
          transfer: 'Überweisung',
          online: 'Online',
          cash: 'Bar',
          card: 'Karte',
        }[data.method] ?? data.method;
      const bytes = await createPaymentReceiptPdf({ ...data, methodLabel });
      c.header('Content-Type', 'application/pdf');
      c.header(
        'Content-Disposition',
        `inline; filename="beleg-${data.receiptNumber}.pdf"`,
      );
      return c.body(bytes as unknown as ArrayBuffer);
    },
  );
  app.get('/public/driver-portal/waitlist-offers', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const current = await access(c.req.raw);
    if (!current) return c.json({ error: 'Not found' }, 404);
    const offers = await portal.waitlistOffers(current.context, current.token);
    return offers ? c.json({ offers }) : c.json({ error: 'Not found' }, 404);
  });

  app.post('/public/driver-portal/payment/checkout', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    if (!(await originGuard.sameOrigin(c)))
      return c.json({ error: 'Not found' }, 404);
    const current = await access(c.req.raw);
    if (!current) return c.json({ error: 'Not found' }, 404);
    if (!onlinePaymentConfigured(deps))
      return c.json({ error: 'Unavailable' }, 503);
    const view = await portal.view(current.context, current.token);
    if (!view?.payment) return c.json({ error: 'Not found' }, 404);
    const result = await createInvoiceCheckout(
      deps,
      current.context,
      view.payment.invoiceId,
      (slug) => `/events/${encodeURIComponent(slug)}/my-entry`,
    );
    if (result.status === 201)
      return c.json(
        {
          clientSecret: result.clientSecret,
          ...(result.dueAt ? { dueAt: result.dueAt } : {}),
        },
        201,
      );
    if (result.status === 409) return c.json({ error: 'Payment pending' }, 409);
    return result.status === 404
      ? c.json({ error: 'Not found' }, 404)
      : c.json({ error: 'Unavailable' }, 503);
  });
  // Publishable key for the embedded checkout; the tenant comes from the portal session.
  app.get('/public/driver-portal/payment/config', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const current = await access(c.req.raw);
    if (!current) return c.json({ error: 'Not found' }, 404);
    if (!deps.paymentProvider || !onlinePaymentConfigured(deps))
      return c.json({ error: 'Unavailable' }, 503);
    const { publishableKey, accountId } =
      deps.paymentProvider.checkoutClientConfig({
        organizationId: current.context.organizationId,
      });
    return c.json({ publishableKey, ...(accountId ? { accountId } : {}) });
  });
  app.post('/public/driver-portal/payment/cancel', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    if (!(await originGuard.sameOrigin(c)))
      return c.json({ error: 'Not found' }, 404);
    const current = await access(c.req.raw);
    if (!current) return c.json({ error: 'Not found' }, 404);
    if (!onlinePaymentConfigured(deps))
      return c.json({ error: 'Unavailable' }, 503);
    const view = await portal.view(current.context, current.token);
    if (!view?.payment) return c.json({ error: 'Not found' }, 404);
    const result = await cancelInvoiceCheckout(
      deps,
      current.context,
      view.payment.invoiceId,
    );
    if (result === 'cancelled') return c.json({ cancelled: true });
    if (result === 'completed')
      return c.json({ error: 'Payment pending' }, 409);
    return result === 'nothing_pending'
      ? c.json({ error: 'Not found' }, 404)
      : c.json({ error: 'Unavailable' }, 503);
  });
}
