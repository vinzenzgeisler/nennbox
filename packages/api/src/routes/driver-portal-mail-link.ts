import { ParticipantLocaleSchema } from '@nennbox/contracts';
import { noStore } from './no-store.js';
import { participantAccessTokenPattern } from '@nennbox/contracts';
import { z } from 'zod';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { logMissingParticipantAccessKey } from '../participant-access-key-check.js';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';

const tokenSchema = z.string().regex(participantAccessTokenPattern);

type PortalMailLinkBudget = (
  c: Parameters<PublicRegistrationRouteDeps['consumeRegistrationBudget']>[0] &
    Parameters<PublicRegistrationRouteDeps['setRetryAfter']>[0],
  org: string,
  scope: string,
  limit: number,
) => Promise<429 | 503 | null>;

/**
 * Token-based mail-link helpers and the step-up flow for sensitive
 * participant data (#291). All answers stay uniform so the routes reveal
 * nothing about a token's existence or state.
 */
export function registerDriverPortalMailLinkRoutes(
  routes: ApiRoutesContext,
  portal: DriverPortalRepository,
  cookieToken: (request: Request) => string | null,
  budget: PortalMailLinkBudget,
): void {
  const { app, deps, resolvePublicContext, originGuard } = routes;
  const sameOrigin = originGuard.sameOrigin;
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
        locale: ParticipantLocaleSchema.default('de'),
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
    logMissingParticipantAccessKey(deps.logger, 'mail-link/resend');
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
      .object({ locale: ParticipantLocaleSchema.default('de') })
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
    logMissingParticipantAccessKey(deps.logger, 'step-up/request');
    await portal.requestStepUp(context, token, parsed.data.locale);
    return c.json({ sent: true });
  });
  /**
   * Answers the security question (postal code of the registered address, else
   * birth date) and opens the 24-hour step-up window. The answer has one shape
   * whatever was wrong: no hint which part failed, only the attempts left.
   */
  app.post('/public/driver-portal/step-up/challenge', async (c) => {
    noStore(c);
    const none = { confirmed: false, attemptsLeft: 0 };
    if (!(await sameOrigin(c))) return c.json(none, 404);
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    const parsed = z
      .object({ answer: z.string().trim().min(1).max(32) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!context || !token || !parsed.success) return c.json(none, 404);
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-stepup-challenge',
      12,
    );
    if (blocked) return c.json(none, blocked);
    const result = await portal.confirmStepUpAnswer(
      context,
      token,
      parsed.data.answer,
    );
    return c.json({
      confirmed: result.confirmed,
      attemptsLeft: result.attemptsLeft,
    });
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
}
