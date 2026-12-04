import { createHash, timingSafeEqual } from 'node:crypto';
import {
  checkDomain,
  type DomainCheckOptions,
} from '../self-hosting/domain-check.js';
import { runSmtpTest } from '../self-hosting/smtp-test.js';
import { isStaffSetupOpen } from './staff-setup.js';
import type { ApiRoutesContext } from './context.js';

const address = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const digest = (value: string) => createHash('sha256').update(value).digest();

/** At most `limit` test mails per minute: the endpoint sends real mail. */
function createBudget(limit: number) {
  const stamps: number[] = [];
  return () => {
    const now = Date.now();
    while (stamps.length && now - stamps[0]! > 60_000) stamps.shift();
    if (stamps.length >= limit) return false;
    stamps.push(now);
    return true;
  };
}

type Input = { to: string; locale: 'de' | 'en' };
function readInput(body: unknown): Input | null {
  const data =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const to = typeof data.to === 'string' ? data.to.trim() : '';
  if (!address.test(to) || to.length > 254) return null;
  return { to, locale: data.locale === 'en' ? 'en' : 'de' };
}

/**
 * First-start helpers: the SMTP test mail (setup token before the first administrator
 * exists, administrator afterwards), the instance identity used by the domain check,
 * and the read-only domain status.
 */
export function registerSelfHostingRoutes(context: ApiRoutesContext): void {
  const { app, deps, requireMember } = context;
  const hosting = deps.selfHosting;
  if (!hosting) return;
  const spend = createBudget(6);
  // Public and harmless: a random per-process value, used to prove a domain leads here.
  app.get('/health/instance', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ instanceId: hosting.instanceId });
  });
  if (hosting.mailTest) {
    const sender = hosting.mailTest;
    app.post('/admin/setup/mail-test', async (c) => {
      const guard = await requireMember(c.req.raw, 'organization:update');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const input = readInput(await c.req.json().catch(() => null));
      if (!input) return c.json({ error: 'Invalid request' }, 400);
      if (!spend()) return c.json({ error: 'Too many requests' }, 429);
      c.header('Cache-Control', 'no-store');
      return c.json(await runSmtpTest(sender, input));
    });
    // Before the first administrator exists nobody can sign in, so the operator's
    // setup token authorizes the test instead: a broken SMTP setup must be diagnosable.
    app.post('/auth/setup/mail-test', async (c) => {
      c.header('Cache-Control', 'no-store');
      const body: unknown = await c.req.json().catch(() => null);
      const token =
        body && typeof body === 'object' && 'token' in body
          ? String((body as { token: unknown }).token)
          : '';
      const expected = deps.staffEmailCode?.setupToken;
      if (
        !expected ||
        !timingSafeEqual(digest(token), digest(expected)) ||
        !(await isStaffSetupOpen(deps))
      )
        return c.json({ status: 'invalid_setup' }, 401);
      const input = readInput(body);
      if (!input) return c.json({ error: 'Invalid request' }, 400);
      if (!spend()) return c.json({ error: 'Too many requests' }, 429);
      return c.json(await runSmtpTest(sender, input));
    });
  }
  app.get('/admin/domain', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    c.header('Cache-Control', 'no-store');
    const options: DomainCheckOptions = {
      domain: hosting.domain,
      canonicalBaseUrl: hosting.canonicalBaseUrl,
      instanceId: hosting.instanceId,
      serverAddresses: hosting.serverAddresses ?? [],
      probeAddress: hosting.probeAddress,
      ...(hosting.resolver ? { resolver: hosting.resolver } : {}),
      ...(hosting.probe ? { probe: hosting.probe } : {}),
    };
    return c.json(await checkDomain(options));
  });
}
