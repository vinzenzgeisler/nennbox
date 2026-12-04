import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import type { ApiRoutesContext } from './context.js';
import { onlinePaymentConfigured } from './invoice-checkout.js';

/** A withdrawn credential can reload erasure targets, but never the normal projection. */
export function registerDriverPortalViewRoute(
  routes: ApiRoutesContext,
  portal: DriverPortalRepository,
  cookieToken: (request: Request) => string | null,
): void {
  const { app, deps, resolvePublicContext } = routes;
  app.get('/public/driver-portal/health-erasure', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    const view =
      context && token ? await portal.healthErasureView(context, token) : null;
    return view ? c.json(view) : c.json({ error: 'Link unavailable' }, 404);
  });
  app.get('/public/driver-portal', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    if (!context || !token) return c.json({ error: 'Link unavailable' }, 404);
    const view = await portal.view(context, token);
    if (!view) return c.json({ error: 'Link unavailable' }, 404);
    // Online payment follows the event's own setting: switched off, no button.
    const checkout =
      view.payment && onlinePaymentConfigured(deps) && deps.checkoutRepository
        ? await deps.checkoutRepository.get(context, view.payment.invoiceId)
        : null;
    return c.json({
      ...view,
      payment: view.payment && {
        ...view.payment,
        onlinePayable:
          Boolean(checkout?.onlineEnabled) &&
          view.payment.status !== 'paid' &&
          view.payment.status !== 'cancelled' &&
          view.payment.totalCents > view.payment.paidCents,
        checkoutPending: Boolean(checkout?.pendingSession),
      },
    });
  });
}
