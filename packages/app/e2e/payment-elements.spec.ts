import { expect, test } from '@playwright/test';
import Stripe from 'stripe';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

// A real seeded form and return flow. Stripe itself is mocked in keyless CI;
// opt-in local runs open one test-mode session, never confirm/pay/refund it.
test('participant payment uses the club frame and an own confirmation button', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const key = process.env.STRIPE_SECRET_KEY;
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
  const real = Boolean(key && publishableKey);
  let clientSecret = 'cs_test_browser_secret_fixture';
  if (real) {
    if (!key!.startsWith('sk_test_') || !publishableKey!.startsWith('pk_test_'))
      throw new Error('Test-mode keys required');
    const stripe = new Stripe(key!, { apiVersion: '2026-08-26.dahlia' });
    // Synthetic UI probe, not a NENNBOX invoice; no live data or ledger metadata.
    const session = await stripe.checkout.sessions
      .create({
        mode: 'payment',
        ui_mode: 'elements',
        payment_method_types: ['card'],
        customer_email: 'ui-probe@example.com',
        return_url: 'https://example.com/nennbox-ui-probe-return',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'eur',
              unit_amount: 100,
              product_data: {
                name: 'Historischer Bergpreis 2027 · UI-Prüfung',
              },
            },
          },
        ],
      })
      .catch(() => {
        throw new Error('Stripe test session could not be opened');
      });
    expect(session.livemode).toBe(false);
    expect(session.payment_status).toBe('unpaid');
    expect(session.ui_mode).toBe('elements');
    expect(session.customer_email).toBe('ui-probe@example.com');
    expect(session.payment_method_types).not.toContain('link');
    expect(session.payment_method_types).not.toContain('sepa_debit');
    if (!session.client_secret) throw new Error('Missing test session secret');
    clientSecret = session.client_secret;
  }
  await page.route('**/invoices/*/payment-status', (route) =>
    route.fulfill({ json: { status: 'open', checkoutOpen: false } }),
  );
  await page.route('**/payment-config', (route) =>
    route.fulfill({
      json: { publishableKey: publishableKey ?? 'pk_test_fixture' },
    }),
  );
  await page.route('**/invoices/*/checkout', (route) =>
    route.fulfill({
      status: 201,
      json: { clientSecret, dueAt: '2027-01-15T12:00:00Z' },
    }),
  );
  if (!real)
    await page.route('https://js.stripe.com/**', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.Stripe = () => ({ initCheckoutElementsSdk: () => ({
      on() {}, loadActions: async () => ({ type: 'success', actions: {
        getSession: () => ({ canConfirm: false, email: 'ui-probe@example.com', lineItems: [{ name: 'Historischer Bergpreis 2027' }], total: { total: { amount: '1,00 €' } } }),
        confirm: async () => ({ type: 'error', error: { message: 'Mock: keine Zahlung' } }),
      } }),
      createPaymentElement: () => ({ on(name, handler) { if (name === 'ready') setTimeout(handler, 0); }, mount(node) { node.innerHTML = '<p>Stripe Payment Element (Mock)</p><div class="nb-reg-field"><label>Kartendaten</label><input disabled placeholder="Sichere Stripe-Felder (Mock)"></div>'; }, destroy() {} }),
      createExpressCheckoutElement: () => ({ on() {}, mount() {}, destroy() {} }),
    }) });`,
      }),
    );
  await page.goto(
    '/events/historischer-bergpreis-2027/register?payment=return&invoice=ui-probe',
  );
  await expect(
    page.getByRole('heading', { name: 'Zahlung', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Jetzt bezahlen', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Online bezahlen', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('ui-probe@example.com', { exact: true }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('15.01.2027', { exact: true })).toBeVisible();
  if (real)
    await expect(
      page
        .frameLocator('iframe[src*="elements-inner-payment-"]')
        .getByRole('textbox', { name: /Kartennummer|Card number/i }),
    ).toBeVisible({ timeout: 45_000 });
  const pay = page.getByRole('button', { name: 'Jetzt bezahlen', exact: true });
  await expect(pay).toHaveClass(/nb-reg-btn/);
  await expect(pay).toBeDisabled();
  await expect(
    page.getByText('Meine Daten für schnellere Bezahlvorgänge speichern'),
  ).toHaveCount(0);
  // No card input and no confirmation. The unpaid probe expires automatically.
  const directory = process.env.STRIPE_SCREENSHOT_DIR;
  if (directory) mkdirSync(directory, { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (real)
      await expect
        .poll(async () => {
          const handle = await page
            .locator('iframe[src*="elements-inner-payment-"]')
            .elementHandle();
          const frame = await handle?.contentFrame();
          const box = await handle?.boundingBox();
          if (!frame || !box) return false;
          return (
            box.height >=
            (await frame.evaluate(
              () => document.documentElement.scrollHeight,
            )) -
              1
          );
        })
        .toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (directory)
      await page.screenshot({
        path:
          directory +
          '/elements-' +
          (real ? 'sandbox' : 'mock') +
          '-' +
          width +
          '.png',
        fullPage: true,
        animations: 'disabled',
      });
  }
});

test('payment method selection uses spaced brand controls on desktop and phone', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Zahlungsarten');
  const online = page.getByLabel('Online bezahlen anbieten (Stripe)', {
    exact: true,
  });
  await online.check();
  await page
    .getByRole('radio', {
      name: 'Nur bestimmte Zahlungsarten anbieten',
      exact: false,
    })
    .check();
  const methods = page.getByRole('group', {
    name: 'Erlaubte Zahlungsarten',
    exact: true,
  });
  await expect(methods).toHaveClass(/nb-app-selection-list/);
  await expect(
    methods.getByLabel('Karte (inkl. Apple Pay und Google Pay)', {
      exact: true,
    }),
  ).toBeVisible();
  await methods.getByLabel('PayPal', { exact: true }).check();
  await methods.getByLabel('Klarna', { exact: true }).check();
  const directory = process.env.STRIPE_SCREENSHOT_DIR;
  if (directory) mkdirSync(directory, { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForLoadState('networkidle');
    await online.check();
    await page
      .getByRole('radio', {
        name: 'Nur bestimmte Zahlungsarten anbieten',
        exact: false,
      })
      .check();
    await methods.getByLabel('PayPal', { exact: true }).check();
    await methods.getByLabel('Klarna', { exact: true }).check();
    await methods.scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (directory)
      await page.screenshot({
        path: directory + '/methods-' + width + '.png',
        fullPage: true,
        animations: 'disabled',
      });
  }
  // Deliberately do not save: no shared organization/event settings are mutated.
});
