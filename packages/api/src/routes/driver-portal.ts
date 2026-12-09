import { z } from 'zod';
import { assertEventMutationWritable } from '@nennbox/core';
import { EntryChangeSubmitRequest } from '@nennbox/contracts';
import { settleRefundAfterCancellation } from './refund-settlement.js';
import { uploadEntryDocument, ENTRY_DOCUMENT_MAX_BYTES } from '@nennbox/core';
import type { RequestContext } from '@nennbox/core';
import { registerDriverPortalPaymentRoute } from './driver-portal-payment.js';
import { registerDriverPortalViewRoute } from './driver-portal-view.js';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{40,64}$/);
const requestSchema = z
  .object({
    eventSlug: z.string().min(1).max(120),
    email: z.email().max(254),
    locale: z.enum(['de', 'en']).default('de'),
  })
  .strict();
const cookieName = 'driver_portal_session';
const cookieToken = (request: Request) => {
  const raw = request.headers
    .get('cookie')
    ?.split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${cookieName}=`));
  const token = raw?.slice(cookieName.length + 1);
  return token && tokenSchema.safeParse(token).success ? token : null;
};
const noStore = (c: { header(name: string, value: string): void }) =>
  c.header('Cache-Control', 'private, no-store');

/** Accountless access, always resolved against the verified request tenant. */
export function registerDriverPortalRoutes(
  routes: ApiRoutesContext,
  registration: PublicRegistrationRouteDeps,
): void {
  const { app, deps, resolvePublicContext, originGuard } = routes;
  const sameOrigin = originGuard.sameOrigin;
  const portal = deps.driverPortal;
  if (!portal) return;
  const budget = async (
    c: Parameters<typeof registration.consumeRegistrationBudget>[0] &
      Parameters<typeof registration.setRetryAfter>[0],
    org: string,
    scope: string,
    limit: number,
  ) => {
    const result = await registration.consumeRegistrationBudget(c, [
      { key: `${scope}:${org}`, limit, windowMs: 60_000 },
    ]);
    if (result.unavailable) return 503;
    if (!result.allowed) {
      registration.setRetryAfter(c, result.retryAfterMs);
      return 429;
    }
    return null;
  };
  const access = async (
    request: Request,
  ): Promise<{ context: RequestContext; token: string } | null> => {
    const context = await resolvePublicContext(request);
    const token = cookieToken(request);
    if (!context || !token) return null;
    const session = await portal.session(context, token);
    if (!session) return null;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method))
      await assertEventMutationWritable(
        context,
        { kind: 'event', id: session.eventId },
        deps.events,
      );
    return { context, token };
  };
  app.post('/public/driver-portal/request', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Unavailable' }, 403);
    const context = await resolvePublicContext(c.req.raw);
    if (!context) return c.json({ accepted: true });
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-request',
      6,
    );
    if (blocked) return c.json({ error: 'Unavailable' }, blocked);
    const parsed = requestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const capabilities = await deps.organizationCapabilities?.(context);
    if (!capabilities || capabilities.includes('mail.delivery'))
      await portal.request(
        context,
        parsed.data.eventSlug,
        parsed.data.email,
        parsed.data.locale,
      );
    return c.json({ accepted: true });
  });
  app.post('/public/driver-portal/redeem', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c)))
      return c.json({ error: 'Link unavailable' }, 404);
    const context = await resolvePublicContext(c.req.raw);
    if (!context) return c.json({ error: 'Link unavailable' }, 404);
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-redeem',
      20,
    );
    if (blocked) return c.json({ error: 'Link unavailable' }, blocked);
    const parsed = z
      .object({ token: tokenSchema })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Link unavailable' }, 404);
    const token = await portal.redeem(context, parsed.data.token);
    if (!token) return c.json({ error: 'Link unavailable' }, 404);
    // 30 days for a personal mail link session, one hour for a classic
    // single-use link; the repository decides per source (#291).
    c.header(
      'Set-Cookie',
      `${cookieName}=${token.token}; HttpOnly; SameSite=Strict; Path=/public/driver-portal; Max-Age=${token.maxAgeSeconds}${(await originGuard.isSecure(c)) ? '; Secure' : ''}`,
    );
    return c.json({ authenticated: true });
  });
  registerDriverPortalViewRoute(routes, portal, cookieToken, (c, org) =>
    budget(c, org, 'driver-portal-view', 60),
  );
  registerDriverPortalPaymentRoute(routes, portal, access);
  app.post('/public/driver-portal/logout', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Unavailable' }, 403);
    // Drop the server-side session, not just the cookie, so a copied cookie
    // value stops working immediately.
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    if (context && token) await portal.logout(context, token);
    c.header(
      'Set-Cookie',
      `${cookieName}=; HttpOnly; SameSite=Strict; Path=/public/driver-portal; Max-Age=0`,
    );
    return c.json({ done: true });
  });
  // "Überall abmelden": kills every credential of the session's registration
  // group (mail tokens, legacy links, all sessions), not just the own cookie.
  app.post('/public/driver-portal/logout-all', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Unavailable' }, 403);
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    if (!context || !token) return c.json({ done: true });
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-logout-all',
      6,
    );
    if (blocked) return c.json({ error: 'Unavailable' }, blocked);
    await portal.logoutAll(context, token);
    c.header(
      'Set-Cookie',
      `${cookieName}=; HttpOnly; SameSite=Strict; Path=/public/driver-portal; Max-Age=0`,
    );
    return c.json({ done: true });
  });
  /**
   * Masked resend target of a presented mail token. Only the token holder can
   * ask, so showing the masked address reveals nothing new; an unknown or
   * revoked token gets no address (the resend route still answers uniformly).
   */
  app.post('/public/driver-portal/mail-link/resend-info', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ maskedEmail: null }, 200);
    const context = await resolvePublicContext(c.req.raw);
    const parsed = z
      .object({ token: tokenSchema })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!context || !parsed.success) return c.json({ maskedEmail: null });
    const info = await portal.mailLinkResendInfo(context, parsed.data.token);
    return c.json({ maskedEmail: info?.maskedEmail ?? null });
  });
  /**
   * One-click resend for an expired mailed link. The answer is uniform
   * whatever the token's state: no oracle for guessing valid tokens (#291).
   */
  app.post('/public/driver-portal/mail-link/resend', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ sent: true });
    const context = await resolvePublicContext(c.req.raw);
    const parsed = z
      .object({
        token: tokenSchema,
        locale: z.enum(['de', 'en']).default('de'),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!context || !parsed.success) return c.json({ sent: true });
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-resend',
      6,
    );
    if (blocked) return c.json({ sent: true });
    await portal.resendLink(context, parsed.data.token, parsed.data.locale);
    return c.json({ sent: true });
  });
  /** Mails a fresh 6-digit step-up code to the session's contact address. */
  app.post('/public/driver-portal/step-up/request', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ sent: true });
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    const parsed = z
      .object({ locale: z.enum(['de', 'en']).default('de') })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!context || !token || !parsed.success) return c.json({ sent: true });
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-stepup-request',
      6,
    );
    if (blocked) return c.json({ sent: true });
    await portal.requestStepUp(context, token, parsed.data.locale);
    return c.json({ sent: true });
  });
  /** Confirms a step-up code and opens the 15-minute window for sensitive actions. */
  app.post('/public/driver-portal/step-up/confirm', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ confirmed: false }, 404);
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    const parsed = z
      .object({ code: z.string().regex(/^\d{6}$/) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!context || !token || !parsed.success)
      return c.json({ confirmed: false }, 404);
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-stepup-confirm',
      12,
    );
    if (blocked) return c.json({ confirmed: false }, blocked);
    return (await portal.confirmStepUp(context, token, parsed.data.code))
      ? c.json({ confirmed: true })
      : c.json({ confirmed: false }, 404);
  });
  app.patch('/public/driver-portal/entries/:entryId', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Not found' }, 404);
    const current = await access(c.req.raw);
    const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
    const parsed = EntryChangeSubmitRequest.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!current || !entryId.success)
      return c.json({ error: 'Not found' }, 404);
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    // The server decides per field: free applies, approval files a request, locked refuses.
    const result = await portal.submitChanges(
      current.context,
      current.token,
      entryId.data,
      parsed.data.changes,
    );
    if (result.result === 'not_found')
      return c.json({ error: 'Not found' }, 404);
    if (result.result === 'refused')
      return c.json({ error: 'refused', refused: result.refused }, 422);
    return c.json({
      applied: result.applied,
      requested: result.requested,
      unchanged: result.unchanged,
    });
  });
  app.post(
    '/public/driver-portal/entries/:entryId/changes/:changeId/withdraw',
    async (c) => {
      noStore(c);
      if (!(await sameOrigin(c))) return c.json({ error: 'Not found' }, 404);
      const current = await access(c.req.raw);
      const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
      const changeId = z.string().uuid().safeParse(c.req.param('changeId'));
      if (!current || !entryId.success || !changeId.success)
        return c.json({ error: 'Not found' }, 404);
      return (await portal.withdrawChange(
        current.context,
        current.token,
        entryId.data,
        changeId.data,
      ))
        ? c.json({ withdrawn: true })
        : c.json({ error: 'Not found' }, 404);
    },
  );
  // Health data (blood group, emergency contact) can be deleted at any time, whatever the form says.
  app.delete(
    '/public/driver-portal/entries/:entryId/health-data',
    async (c) => {
      noStore(c);
      if (!(await sameOrigin(c))) return c.json({ error: 'Not found' }, 404);
      const context = await resolvePublicContext(c.req.raw);
      const token = cookieToken(c.req.raw);
      const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
      if (!context || !token || !entryId.success)
        return c.json({ error: 'Not found' }, 404);
      const blocked = await budget(
        c,
        context.organizationId,
        'driver-portal-health-delete',
        12,
      );
      if (blocked) return c.json({ error: 'Unavailable' }, blocked);
      return (await portal.deleteHealthData(context, token, entryId.data))
        ? c.json({ deleted: true })
        : c.json({ error: 'Not found' }, 404);
    },
  );
  app.post('/public/driver-portal/entries/:entryId/withdraw', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Not found' }, 404);
    const current = await access(c.req.raw);
    const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
    if (!current || !entryId.success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = z
      .object({ confirmed: z.literal(true) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Confirmation required' }, 400);
    const updated = await portal.withdraw(
      current.context,
      current.token,
      entryId.data,
    );
    if (updated)
      await settleRefundAfterCancellation(deps, current.context, entryId.data);
    return updated
      ? c.json({ withdrawn: true })
      : c.json({ error: 'Not found' }, 404);
  });
  if (deps.objectStorage)
    app.post('/public/driver-portal/entries/:entryId/documents', async (c) => {
      noStore(c);
      if (!(await sameOrigin(c))) return c.json({ error: 'Not found' }, 404);
      const current = await access(c.req.raw);
      const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
      if (!current || !entryId.success)
        return c.json({ error: 'Not found' }, 404);
      const owned = await portal.ownsEntry(
        current.context,
        current.token,
        entryId.data,
      );
      if (!owned || owned.statusCategory === 'withdrawn')
        return c.json({ error: 'Not found' }, 404);
      const blocked = await budget(
        c,
        current.context.organizationId,
        'driver-portal-upload',
        12,
      );
      if (blocked) return c.json({ error: 'Unavailable' }, blocked);
      const form = await c.req.formData().catch(() => null);
      const file = form?.get('file');
      const typeKey = form?.get('typeKey');
      if (
        !(file instanceof File) ||
        typeof typeKey !== 'string' ||
        file.size > ENTRY_DOCUMENT_MAX_BYTES
      )
        return c.json({ error: 'Invalid upload' }, 422);
      const result = await uploadEntryDocument(
        { ...current.context, permissions: new Set(['entry:write']) },
        {
          entryId: entryId.data,
          typeKey,
          fileName: file.name,
          contentType: file.type,
          body: new Uint8Array(await file.arrayBuffer()),
          actor: 'driver-portal',
        },
        { documents: deps.entryDocuments, storage: deps.objectStorage! },
      );
      return result.ok
        ? c.json({ uploaded: true }, 201)
        : c.json(
            { error: result.reason },
            result.error === 'not_found' ? 404 : 422,
          );
    });
}
