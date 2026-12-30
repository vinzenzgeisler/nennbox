import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { eq, inArray } from 'drizzle-orm';
import type { Page } from '@playwright/test';
import {
  emailOutbox,
  entries,
  eventClasses,
  events,
  invoices,
  organizationMemberships,
  organizations,
  people,
  userIdentities,
  registrationGroups,
  vehicles,
  type Database,
} from '@nennbox/adapter-postgres';

const run = promisify(execFile);

/** The Stripe CLI; `STRIPE_CLI` overrides the default install location. */
export const stripeCli =
  process.env.STRIPE_CLI ?? join(homedir(), '.local', 'bin', 'stripe');

/** Events the product subscribes to, plus the refund event that must be acknowledged. */
export const forwardedEvents = [
  'checkout.session.completed',
  'checkout.session.expired',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'charge.refunded',
] as const;

/** The CLI reads the key from this variable, so it never appears on a command line or in logs. */
const cliEnv = (secretKey: string) => ({
  ...process.env,
  STRIPE_API_KEY: secretKey,
});

/** Signing secret of `stripe listen`; stable for the account and device. */
export async function listenSecret(secretKey: string): Promise<string> {
  const { stdout } = await run(stripeCli, ['listen', '--print-secret'], {
    env: cliEnv(secretKey),
    timeout: 30_000,
  });
  const secret = stdout.trim();
  if (!secret.startsWith('whsec_'))
    throw new Error('stripe listen did not return a signing secret');
  return secret;
}

/** Forwards the account's test-mode events to the local webhook route. */
export async function startListener(
  secretKey: string,
  forwardTo: string,
): Promise<ChildProcess> {
  const child = spawn(
    stripeCli,
    [
      'listen',
      '--forward-to',
      forwardTo,
      '--events',
      forwardedEvents.join(','),
    ],
    { env: cliEnv(secretKey), stdio: ['ignore', 'pipe', 'pipe'] },
  );
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('stripe listen was not ready in time')),
      30_000,
    );
    // Output is only scanned for readiness; it can carry event payloads and is never printed.
    const scan = (chunk: Buffer) => {
      if (chunk.toString().includes('Ready!')) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout?.on('data', scan);
    child.stderr?.on('data', scan);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`stripe listen exited early (${code})`));
    });
  });
  return child;
}

/** Opt-in sandbox harness for session-based Elements; payment assertions stay unchanged. */
export const payPage = (publishableKey: string, clientSecret: string) =>
  `<!doctype html><html lang="en"><body><div id="checkout"></div><button id="pay" disabled>Pay</button><p id="error" role="alert"></p>
<script src="https://js.stripe.com/endive/stripe.js"></script>
<script>
(async () => {
  const checkout = Stripe(` +
  JSON.stringify(publishableKey) +
  `, { locale: 'en' })
    .initCheckoutElementsSdk({ clientSecret: ` +
  JSON.stringify(clientSecret) +
  ` });
  const loaded = await checkout.loadActions();
  if (loaded.type !== 'success') throw new Error('Checkout unavailable');
  const payment = checkout.createPaymentElement();
  payment.mount('#checkout');
  const button = document.querySelector('#pay');
  button.disabled = false;
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    const result = await loaded.actions.confirm({ email: 'sandbox-payer@example.test' });
    if (result.type === 'error') {
      document.querySelector('#error').textContent = result.error.message;
      button.disabled = false;
    }
  };
})();
</script></body></html>`;

export const testCards = {
  success: '4242424242424242',
  threeDSecure: '4000002500003155',
  declined: '4000000000000002',
} as const;

/** Fills Stripe-hosted Payment Element fields and uses the harness's own button. */
export async function payWithCard(page: Page, card: string): Promise<void> {
  const form = page.frameLocator('iframe[src*="elements-inner-payment-"]');
  await form.getByLabel('Card number').fill(card, { timeout: 45_000 });
  await form.getByLabel('Expiration date').fill('12 / 34');
  await form.getByLabel('Security code').fill('123');
  const name = form.getByLabel('Name on card');
  if (await name.count()) await name.fill('Sandbox Payer');
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
}

/** The test-mode 3-D Secure challenge: complete it as the cardholder. */
export async function completeThreeDSecure(page: Page): Promise<void> {
  const challengeFrame = () =>
    page.frames().find((frame) => frame.name() === 'stripe-challenge-frame');
  await until(async () => challengeFrame(), '3-D Secure challenge');
  // The test page binds its button a moment after it appears; a click before
  // that is lost, so repeat until the challenge is gone.
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.waitForTimeout(3000);
    const challenge = challengeFrame();
    if (!challenge) return;
    await challenge
      .getByRole('button', { name: /complete/i })
      .click({ timeout: 10_000 })
      .catch(() => undefined);
  }
}

async function until<T>(
  read: () => Promise<T | undefined>,
  what: string,
  timeoutMs = 60_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

export interface SeededInvoice {
  /** Members of the organization by role, as the `x-test-user` header names them. */
  readonly users: { readonly cashier: string; readonly office: string };
  readonly organizationId: string;
  readonly eventSlug: string;
  readonly invoiceId: string;
}

/** One organization with an open event, one entry and an invoice of 42,00 € with online payment enabled. */
export async function seedInvoice(
  db: Database,
  onlineMethods: readonly string[],
): Promise<SeededInvoice> {
  const suffix = crypto.randomUUID().slice(0, 8);
  const [org] = await db
    .insert(organizations)
    .values({
      slug: `sandbox-${suffix}`,
      name: 'Sandbox Club',
      timezone: 'UTC',
      locale: 'de',
      currency: 'EUR',
      registrationFormConfig: {
        payments: { onlineEnabled: true, onlineMethods: [...onlineMethods] },
      },
    })
    .returning();
  const [event] = await db
    .insert(events)
    .values({
      organizationId: org!.id,
      slug: 'sandbox-rallye',
      name: 'Sandbox Rallye',
      startsOn: '2035-06-01',
      endsOn: '2035-06-02',
      status: 'open',
    })
    .returning();
  const [klass] = await db
    .insert(eventClasses)
    .values({
      organizationId: org!.id,
      eventId: event!.id,
      name: 'GT',
      code: 'GT',
      vehicleType: 'car',
    })
    .returning();
  const email = `driver-${suffix}@example.test`;
  const [person] = await db
    .insert(people)
    .values({
      organizationId: org!.id,
      firstName: 'Ada',
      lastName: 'Sandbox',
      email,
    })
    .returning();
  const [vehicle] = await db
    .insert(vehicles)
    .values({ organizationId: org!.id, make: 'Porsche', model: '911' })
    .returning();
  const [group] = await db
    .insert(registrationGroups)
    .values({
      organizationId: org!.id,
      eventId: event!.id,
      personId: person!.id,
      contactEmail: email,
    })
    .returning();
  await db.insert(entries).values({
    orgaCode: `S-${crypto.randomUUID()}`,
    organizationId: org!.id,
    eventId: event!.id,
    classId: klass!.id,
    registrationGroupId: group!.id,
    driverPersonId: person!.id,
    vehicleId: vehicle!.id,
    verificationStatus: 'verified',
  });
  const [invoice] = await db
    .insert(invoices)
    .values({
      organizationId: org!.id,
      eventId: event!.id,
      registrationGroupId: group!.id,
      totalCents: 4200,
      currency: 'EUR',
      paymentReference: `RF-${suffix}`,
    })
    .returning();
  const users = {
    cashier: `cashier-${suffix}`,
    office: `office-${suffix}`,
  };
  for (const [role, subject] of Object.entries(users)) {
    const [identity] = await db
      .insert(userIdentities)
      .values({ issuer: 'sandbox', subject })
      .returning();
    await db.insert(organizationMemberships).values({
      organizationId: org!.id,
      userIdentityId: identity!.id,
      role,
      status: 'active',
    });
  }
  return {
    users,
    organizationId: org!.id,
    eventSlug: event!.slug,
    invoiceId: invoice!.id,
  };
}

export async function removeSeeded(
  db: Database,
  organizationIds: readonly string[],
): Promise<void> {
  if (!organizationIds.length) return;
  // Payment mails queued by the webhook reference the event.
  await db
    .delete(emailOutbox)
    .where(inArray(emailOutbox.organizationId, [...organizationIds]));
  await db
    .delete(events)
    .where(inArray(events.organizationId, [...organizationIds]));
  await db
    .delete(organizations)
    .where(inArray(organizations.id, [...organizationIds]));
  await db.delete(userIdentities).where(eq(userIdentities.issuer, 'sandbox'));
}
