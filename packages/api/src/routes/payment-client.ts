import type { ApiRoutesContext } from './context.js';
import { onlinePaymentConfigured } from './invoice-checkout.js';

/**
 * Read-only payment endpoints for the browser: what it needs to mount the
 * embedded checkout, what a returning payer sees, and whether the office can
 * expect online payment to work at all.
 */
export function registerPaymentClientRoutes(context: ApiRoutesContext): void {
  const { app, deps, resolvePublicContext, requireMember } = context;

  // Publishable key (public by design) for `initEmbeddedCheckout`. It is
  // resolved by the provider per organization, so a Connect adapter can name
  // the connected account here without a new endpoint.
  app.get('/public/organizations/:organizationId/payment-config', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const requestContext = await resolvePublicContext(c.req.raw);
    if (
      !requestContext ||
      requestContext.organizationId !== c.req.param('organizationId')
    )
      return c.json({ error: 'Not found' }, 404);
    if (!deps.paymentProvider || !onlinePaymentConfigured(deps))
      return c.json({ error: 'Unavailable' }, 503);
    const { publishableKey, accountId } =
      deps.paymentProvider.checkoutClientConfig({
        organizationId: requestContext.organizationId,
      });
    return c.json({ publishableKey, ...(accountId ? { accountId } : {}) });
  });

  // The page the payer returns to reads this instead of trusting the URL: the
  // ledger, booked by the signed webhook, decides what "paid" means.
  app.get(
    '/public/organizations/:organizationId/invoices/:invoiceId/payment-status',
    async (c) => {
      c.header('Cache-Control', 'private, no-store');
      const requestContext = await resolvePublicContext(c.req.raw);
      if (
        !requestContext ||
        requestContext.organizationId !== c.req.param('organizationId') ||
        !deps.checkoutRepository
      )
        return c.json({ error: 'Not found' }, 404);
      const invoice = await deps.checkoutRepository.get(
        requestContext,
        c.req.param('invoiceId'),
      );
      if (!invoice) return c.json({ error: 'Not found' }, 404);
      return c.json({
        status: invoice.status,
        totalCents: invoice.totalCents,
        paidCents: invoice.paidCents,
        currency: invoice.currency,
        checkoutOpen: Boolean(invoice.pendingSession),
      });
    },
  );

  // Settings page: online payment can be switched on while the server has no
  // provider keys. The office is told instead of the option silently vanishing.
  app.get('/admin/payments/provider', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const guard = await requireMember(c.req.raw);
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const configured = onlinePaymentConfigured(deps);
    return c.json({
      configured,
      mode:
        configured && deps.paymentProvider
          ? deps.paymentProvider.checkoutClientConfig({
              organizationId: guard.context.organizationId,
            }).mode
          : null,
    });
  });
}
