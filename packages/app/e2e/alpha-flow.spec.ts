import {
  continueRegistration,
  passOptionalRegistrationSteps,
  startRegistration,
} from './support/registration-navigation.js';
import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { mkdirSync, readFileSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';

// The payment test continues with the entry that the lifecycle test registered.
test.describe.configure({ mode: 'serial' });
const shared: {
  eventId: string;
  participant: string;
  participantName: string;
} = {
  eventId: '',
  participant: '',
  participantName: '',
};
const mailpitBaseUrl =
  process.env.NENNBOX_MAILPIT_URL ??
  process.env.COMMUNITY_MAILPIT_BASE_URL ??
  'http://localhost:8025';
const apiBaseUrl =
  process.env.NENNBOX_API_URL ??
  process.env.COMMUNITY_API_BASE_URL ??
  'http://localhost:3000';
const stripeScreenshotDir =
  process.env.STRIPE_SCREENSHOT_DIR ?? 'packages/app/test-results/stripe';

test('Community registration and admin lifecycle with API setup', async ({
  page,
  request,
}) => {
  // Includes SMTP/job polling and desktop/mobile evidence for the whole lifecycle.
  test.setTimeout(180_000);
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible({ timeout: 30_000 });

  // Labelled test setup via the logged-in admin API.
  const api = async (
    path: string,
    method = 'GET',
    data?: unknown,
    headers: Record<string, string> = {},
  ) =>
    request.fetch(`${apiBaseUrl}${path}`, {
      method,
      headers: {
        ...(await adminApiHeaders(page.context())),
        ...headers,
        ...(data ? { 'content-type': 'application/json' } : {}),
      },
      ...(data ? { data } : {}),
    });
  const call = async (
    path: string,
    method: string,
    data: unknown,
    status = 200,
  ) => {
    const response = await api(path, method, data);
    expect(
      response.status(),
      `test setup ${method} ${path}: ${await response.text()}`,
    ).toBe(status);
    return response.json();
  };
  const communityOrganizationId = (
    await (await api('/runtime/bootstrap')).json()
  ).organization.id as string;
  await ensurePaymentRecipient(call, 'MSC Alpha');
  const slug = `alpha-${randomUUID().slice(0, 8)}`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: 'Alpha E2E Event',
      startsOn: '2027-06-01',
      languages: ['de'],
      endsOn: '2027-06-02',
    },
    201,
  );
  const cls = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Alpha Class',
      code: 'A',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: null,
      closed: false,
    },
    201,
  );
  const betaClass = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Beta Class',
      code: 'B',
      vehicleType: 'car',
      sortOrder: 1,
      maxParticipants: null,
      closed: false,
    },
    201,
  );
  for (const [classId, baseCents] of [
    [cls.id, 1000],
    [betaClass.id, 1500],
  ]) {
    await call(`/admin/events/${event.id}/pricing/${classId}`, 'PUT', {
      baseCents,
      additionalEntryAdjustmentCents: 0,
      earlyBirdDeadline: null,
      earlyBirdDiscountCents: 0,
    });
  }
  await call(`/admin/events/${event.id}/registration-form-config`, 'PUT', {
    welcomeText: 'Alpha E2E registration',
    // The event asks for a phone number, hides the city and requires the engine size.
    fields: {
      phone: { state: 'required' },
      city: { state: 'hidden' },
      displacement: { state: 'required' },
    },
    payments: { onlineEnabled: true, onlineMethods: [], bankTransfer: true },
    customFields: [
      {
        key: 'vehicle_photo',
        type: 'file',
        required: true,
        label: { de: 'Fahrzeugfoto', en: 'Vehicle photo' },
      },
    ],
  });
  const consent =
    'Ich akzeptiere die Teilnahmebedingungen des Alpha-E2E-Tests.';
  const healthConsent =
    'Ich willige in die Speicherung meiner Gesundheitsangaben ein.';
  await call(`/admin/events/${event.id}/consents`, 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text: consent,
        hash: createHash('sha256').update(consent).digest('hex'),
        required: true,
      },
      {
        key: 'health',
        version: '1',
        language: 'de',
        text: healthConsent,
        hash: createHash('sha256').update(healthConsent).digest('hex'),
        required: false,
      },
    ],
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });

  const participantSuffix = randomUUID().slice(0, 8);
  const participant = `alpha-${participantSuffix}@example.test`;
  const participantName = `Ada Lovelace ${participantSuffix}`;
  shared.eventId = event.id;
  shared.participant = participant;
  shared.participantName = participantName;
  mkdirSync('packages/app/test-results/alpha', { recursive: true });
  const shots = async (name: string) => {
    const viewport = page.viewportSize();
    try {
      const viewports =
        name === 'public-payment-step'
          ? [
              [1920, 1080],
              [1440, 900],
              [390, 844],
            ]
          : [
              [1440, 900],
              [1920, 1080],
              [2200, 1080],
              [390, 844],
            ];
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height });
        await page.screenshot({
          fullPage: name === 'public-payment-step',
          path:
            name === 'public-payment-step'
              ? `${stripeScreenshotDir}/${width}.png`
              : `packages/app/test-results/alpha/${name}-${width}.png`,
        });
      }
    } finally {
      if (viewport) await page.setViewportSize(viewport);
    }
  };
  await page.goto(`/events/${slug}/register`);
  await expect(page.getByRole('heading', { name: event.name })).toBeVisible();
  await startRegistration(page, cls.id);
  await page.getByLabel('Vorname').fill('Ada');
  await page.getByLabel('Nachname').fill(`Lovelace ${participantSuffix}`);
  await page.getByLabel('Kontakt-E-Mail').fill(participant);
  await page.getByLabel('Geburtsdatum').fill('1990-12-10');
  // The event hides the city, so there is no such field; the phone number is required.
  await expect(page.getByLabel('Ort', { exact: true })).toHaveCount(0);
  await page.getByLabel('Straße und Hausnummer').fill('Musterweg 1');
  await page.getByLabel('PLZ', { exact: true }).fill('01067');
  await page.getByLabel('Veröffentlichung').selectOption('initials');
  const uploadedPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pVQAAAAASUVORK5CYII=',
    'base64',
  );
  await page.getByLabel('Fahrzeugfoto').setInputFiles({
    name: 'vehicle.png',
    mimeType: 'image/png',
    buffer: uploadedPng,
  });
  await expect(page.getByRole('status')).toContainText('vehicle.png');
  await shots('public-driver-step');
  await continueRegistration(page, 'Fahrer');
  // Without the required phone number the form stays on the driver step.
  await expect(page.getByLabel('Telefon', { exact: true })).toBeVisible();
  await page.getByLabel('Telefon', { exact: true }).fill('+49 351 123456');
  await continueRegistration(page, 'Fahrer');
  await page.getByLabel('Hersteller').fill('Lotus');
  await page.getByLabel('Modell').fill('Seven');
  await page.getByLabel('Hubraum (cm³)').fill('1600');
  await page.getByText('Weitere Fahrzeugangaben', { exact: true }).click();
  await page.getByLabel('Zylinder').fill('4');
  await page.getByLabel('Besitzer').fill('Ada Lovelace');
  await page.getByLabel('Fahrzeughistorie').fill('Neuaufbau 2019');
  await shots('public-vehicle-step');
  await continueRegistration(page, 'Fahrzeug');
  await passOptionalRegistrationSteps(page, 'Notfall & Gesundheit');
  await page.getByLabel('Notfallkontakt · Name').fill('Bernd Lovelace');
  await page.getByLabel('Notfallkontakt · Telefon').fill('+49 351 999');
  await continueRegistration(page, 'Notfall & Gesundheit');
  await expect(
    page.getByRole('group', { name: 'Bestätigungen', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(consent)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  await expect(page.getByRole('checkbox').first()).toHaveAttribute(
    'aria-required',
    'true',
  );
  await shots('public-consent-step');
  await continueRegistration(page, 'Bestätigungen');
  const requiredConsent = page.getByRole('checkbox').first();
  await expect(requiredConsent).toHaveAttribute('aria-invalid', 'true');
  await expect(requiredConsent).toBeFocused();
  const consentErrorId = await requiredConsent.getAttribute('aria-describedby');
  expect(consentErrorId).toBeTruthy();
  const consentError = page.locator('[id="' + consentErrorId + '"]');
  await expect(consentError).toContainText('Bitte bestätige');
  await expect(page.locator('#registration-errors')).toHaveCount(0);
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await expect(requiredConsent).not.toHaveAttribute('aria-invalid', 'true');
  await expect(consentError).toHaveCount(0);
  await shots('public-consent-accepted');
  await continueRegistration(page, 'Bestätigungen');
  await expect(
    page.getByRole('group', { name: 'Zahlung & Übersicht', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Per Überweisung')).toBeVisible();
  const stripeEnabled = Boolean(
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    process.env.STRIPE_PUBLISHABLE_KEY,
  );
  if (stripeEnabled) {
    await expect(page.getByLabel('Jetzt online bezahlen')).toBeVisible();
    await page.getByLabel('Jetzt online bezahlen').check();
    await expect(
      page.getByText('Nach dem Absenden wählst du die Zahlungsart'),
    ).toBeVisible();
    // The embedded checkout lives in Stripe's iframes; the browser run replaces
    // Stripe.js with a stand-in that mounts a marker, so the app's own flow is
    // what is verified here. The real checkout is covered by the sandbox test.
    await page.route('**/invoices/*/checkout', (route) =>
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          clientSecret: 'cs_test_browser_secret_fixture',
        }),
      }),
    );
    await page.route('https://js.stripe.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `window.Stripe = () => ({
          initCheckoutElementsSdk: ({ clientSecret }) => ({
            loadActions: async () => ({ type: 'success', actions: {
              getSession: () => ({ canConfirm: true, email: 'browser@example.test', lineItems: [{ name: 'Historischer Bergpreis 2027' }], total: { total: { amount: '10,00 €' } } }),
              confirm: async () => ({ type: 'error', error: { message: 'Mock: keine Zahlung ausgeführt' } }),
            } }),
            on() {},
            createPaymentElement: () => ({
              on(name, handler) { if (name === 'ready') setTimeout(handler, 0); },
              mount(element) { element.innerHTML = '<p id="stripe-embedded-mock">Stripe Payment Element Mock ' + clientSecret.length + '</p>'; },
              destroy() {},
            }),
            createExpressCheckoutElement: () => ({ on() {}, mount() {}, destroy() {} }),
          }),
        });`,
      }),
    );
  } else {
    await page.getByLabel('Später bezahlen').check();
  }
  if (stripeEnabled) mkdirSync(stripeScreenshotDir, { recursive: true });
  await shots('public-payment-step');
  const checkoutResponsePromise = stripeEnabled
    ? page.waitForResponse((response) => response.url().includes('/checkout'))
    : null;
  const submissionResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/registration/submissions') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', {
      name: 'Nennung absenden',
    })
    .click();
  const submissionResponse = await submissionResponsePromise;
  const submissionBody = await submissionResponse.json();
  expect(submissionResponse.status(), JSON.stringify(submissionBody)).toBe(202);
  if (stripeEnabled) {
    const checkoutResponse = await checkoutResponsePromise!;
    expect(checkoutResponse.status()).toBe(201);
    await expect(page.locator('#stripe-embedded-mock')).toBeVisible();
    await expect(page).not.toHaveURL(/checkout\.stripe\.com/);
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({
        fullPage: true,
        path: `${stripeScreenshotDir}/embedded-${width}.png`,
      });
    }
    const invoiceId = submissionBody.invoiceId as string;
    // Stripe sends the payer here after the checkout; nothing is booked yet.
    await page.goto(
      `/events/${slug}/register?payment=return&invoice=${encodeURIComponent(invoiceId)}`,
    );
    await expect(
      page.getByRole('heading', { name: 'Zahlung', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Zahlung eingegangen')).toHaveCount(0);
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({
        fullPage: true,
        path: `${stripeScreenshotDir}/return-open-${width}.png`,
      });
    }
    await page.getByRole('button', { name: 'Jetzt bezahlen' }).click();
    await expect(page.locator('#stripe-embedded-mock')).toBeVisible();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;
    const paymentIntentId = `pi_browser_${randomUUID().replaceAll('-', '')}`;
    const webhookEvent = {
      id: `evt_${randomUUID().replaceAll('-', '')}`,
      object: 'event',
      api_version: '2025-04-30.basil',
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_browser',
          object: 'checkout.session',
          payment_status: 'paid',
          amount_total: 1000,
          currency: 'eur',
          payment_intent: paymentIntentId,
          metadata: {
            organizationId: communityOrganizationId,
            invoiceId: submissionBody.invoiceId,
          },
        },
      },
    };
    const rawWebhook = JSON.stringify(webhookEvent);
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload: rawWebhook,
      secret: webhookSecret,
    });
    const webhookResponse = await request.post(
      `${apiBaseUrl}/webhooks/stripe`,
      {
        data: rawWebhook,
        headers: {
          'content-type': 'application/json',
          'stripe-signature': signature,
        },
      },
    );
    const webhookBody = await webhookResponse.text();
    expect(webhookResponse.status(), webhookBody).toBe(200);
    expect(JSON.parse(webhookBody)).toMatchObject({
      received: true,
      duplicate: false,
    });
    await page.reload();
    await expect(page.getByText('Zahlung eingegangen')).toBeVisible();
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({
        fullPage: true,
        path: `${stripeScreenshotDir}/return-paid-${width}.png`,
      });
    }
    // The admin part below needs the desktop layout again.
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  let mail: { ID: string };
  await expect
    .poll(
      async () => {
        const res = await request.get(`${mailpitBaseUrl}/api/v1/messages`);
        if (!res.ok()) return false;
        const body = (await res.json()) as {
          messages?: Array<{ ID: string; To?: unknown }>;
        };
        // Mailpit lists the newest first. The verification mail is the first one
        // sent; a payment confirmation (Stripe-enabled runs) comes after it.
        mail = body.messages
          ?.filter((message) => JSON.stringify(message).includes(participant))
          .at(-1);
        return Boolean(mail);
      },
      { timeout: 30000 },
    )
    .toBe(true);
  const fullMailResponse = await request.get(
    `${mailpitBaseUrl}/api/v1/message/${mail.ID}`,
  );
  expect(
    fullMailResponse.ok(),
    'read verification message from Mailpit',
  ).toBeTruthy();
  const fullMail = await fullMailResponse.json();
  const text = `${fullMail.Text ?? ''}\n${fullMail.HTML ?? ''}`;
  const link = text.match(/https?:\/\/[^\s"<>]+/)?.[0];
  expect(link, 'verification link from Mailpit').toBeTruthy();
  if (!link) throw new Error('verification link from Mailpit is missing');

  // An admin follows the server-supplied warning filter and downloads the same
  // unverified entry as a semicolon-separated Excel CSV.
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(event.id);
  await page.getByRole('button', { name: 'Übersicht' }).click();
  await expect(page.getByRole('region', { name: 'Hinweise' })).toContainText(
    'ohne bestätigte E-Mail-Adresse',
  );
  const filteredRequest = page.waitForRequest(
    (request) =>
      request.url().includes('/admin/entries?') &&
      new URL(request.url()).searchParams.get('verificationStatus') ===
        'unverified' &&
      new URL(request.url()).searchParams.get('eventId') === event.id,
  );
  await page.getByRole('button', { name: 'Nennungen anzeigen' }).click();
  await filteredRequest;
  await expect(
    page.getByRole('row').filter({ hasText: participantName }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Dokumente', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'E-Mail-Prüfung' })
    .selectOption('unverified');
  await expect(
    page.getByRole('combobox', { name: 'Trennzeichen' }),
  ).toHaveValue(';');
  await page.getByRole('button', { name: 'CSV-Export erstellen' }).click();
  const downloadButton = page
    .getByRole('button', { name: 'CSV herunterladen' })
    .first();
  await expect(downloadButton).toBeVisible({ timeout: 30_000 });
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    downloadButton.click(),
  ]);
  const csvPath = await csvDownload.path();
  expect(csvPath).toBeTruthy();
  if (!csvPath) throw new Error('CSV download path is missing');
  const csvBytes = readFileSync(csvPath);
  expect([...csvBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const csvText = csvBytes.toString('utf8');
  expect(csvText).toContain(participantName);
  expect(csvText.split('\r\n')[0]).toContain('";"');

  await page.goto(link);
  await expect(page.getByRole('status')).toContainText(
    /E-Mail bestätigt|Email verified/i,
  );
  await shots('public-confirmation');

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(event.id);
  const row = page.getByRole('row').filter({ hasText: participantName });
  await expect(row).toBeVisible();
  await shots('admin-populated-list');
  await row
    .getByRole('button', { name: `${participantName} Lotus Seven` })
    .click();
  const preview = page.getByRole('complementary', { name: 'Nennungsvorschau' });
  await expect(preview).toContainText('Ada Lovelace');
  await shots('admin-entry-preview');
  const nextActionButton = preview
    .locator('.nb-preview-action-row > .nb-app-btn-primary')
    .first();
  await expect(nextActionButton).toBeVisible();
  await nextActionButton.click();
  await expect(preview).toContainText('Zugelassen');
  await preview.getByRole('button', { name: 'Nennung öffnen' }).click();
  const entryDetail = page.locator('.nb-entry-page');
  const detailTabs = entryDetail.getByRole('tablist', {
    name: 'Bereiche der Nennung',
  });
  await expect(entryDetail).toBeVisible();
  await expect(entryDetail).toContainText(participant);
  // What the participant filled in arrives unchanged in the detail.
  for (const value of [
    '+49 351 123456',
    'Musterweg 1, 01067',
    'Bernd Lovelace · +49 351 999',
    'Nur Initialen',
    '1600 cm³',
    'Ada Lovelace',
    'Neuaufbau 2019',
    'Auto',
  ])
    await expect(entryDetail).toContainText(value);
  // Evidence, downloads and payment live on the explicit documents tab.
  await detailTabs.getByRole('tab', { name: /^Unterlagen\b/ }).click();
  // The accepted consent is shown from its stored evidence, with the exact wording.
  const consents = entryDetail.getByRole('region', { name: 'Einwilligungen' });
  await expect(consents).toContainText('participation');
  await consents.getByText('Wortlaut anzeigen').first().click();
  await expect(consents).toContainText(consent);
  const fileDownload = page.getByRole('link', { name: 'Datei herunterladen' });
  await expect(fileDownload).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    fileDownload.click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^registration-upload-/);
  const downloadPath = await download.path();
  expect(downloadPath, 'downloaded registration file path').toBeTruthy();
  if (!downloadPath) throw new Error('download path is missing');
  expect(readFileSync(downloadPath)).toEqual(uploadedPng);
  await entryDetail.getByRole('button', { name: 'PDF erstellen' }).click();
  const confirmationDownload = entryDetail.getByRole('button', {
    name: 'PDF herunterladen',
  });
  await expect(confirmationDownload).toBeVisible({ timeout: 30_000 });
  const [pdfDownload] = await Promise.all([
    page.waitForEvent('download'),
    confirmationDownload.click(),
  ]);
  const pdfPath = await pdfDownload.path();
  expect(pdfPath).toBeTruthy();
  if (!pdfPath) throw new Error('PDF download path is missing');
  expect(readFileSync(pdfPath).subarray(0, 4).toString()).toBe('%PDF');
  await shots('admin-entry-detail');
  await detailTabs.getByRole('tab', { name: 'Verlauf', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
    /zugelassen|angenommen/i,
  );
  await expect(entryDetail).toContainText('Zugelassen');
  await expect(
    entryDetail.getByRole('button', { name: 'Zulassen' }),
  ).toHaveCount(0);

  const demoEvents = (await call('/admin/events', 'GET', undefined)) as Array<{
    id: string;
    slug: string;
  }>;
  const demoEvent = demoEvents.find(
    (candidate) => candidate.slug === 'historischer-bergpreis-2027',
  );
  expect(
    demoEvent,
    'Historischer Bergpreis demo seed is available',
  ).toBeTruthy();
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(demoEvent!.id);
  const demoRows = page.getByRole('row');
  await expect
    .poll(() => demoRows.count(), { timeout: 90_000 })
    .toBeGreaterThan(12);
  await shots('demo-historic-list');
  const designShotDirectory = process.env.OVERVIEW_SCREENSHOT_DIR;
  if (designShotDirectory) mkdirSync(designShotDirectory, { recursive: true });
  for (const [view, title] of [
    ['Übersicht', 'Übersicht'],
    ['Dokumente', 'Dokumente'],
  ]) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page
      .locator('.nb-admin-nav')
      .getByRole('button', { name: view })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: title }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: view === 'Übersicht' ? 'Klassenbelegung' : 'Nennliste als CSV',
      }),
    ).toBeVisible();
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      if (designShotDirectory)
        await page.screenshot({
          path: `${designShotDirectory}/${view.toLowerCase()}-${width}x${height}.png`,
        });
    }
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page
    .locator('.nb-admin-nav')
    .getByRole('button', { name: 'Nennungen' })
    .click();
  await demoRows.nth(1).locator('button[data-entry-action]').click();
  const demoPreview = page.getByRole('complementary', {
    name: 'Nennungsvorschau',
  });
  await expect(demoPreview).toBeVisible();
  await shots('demo-historic-preview');

  const csvRequest = await api(
    `/admin/events/${event.id}/entries.csv`,
    'GET',
    undefined,
    { 'Idempotency-Key': randomUUID() },
  );
  expect(csvRequest.status(), 'request CSV artifact through admin API').toBe(
    202,
  );
  const job = await csvRequest.json();
  let csv = '';
  await expect
    .poll(
      async () => {
        const res = await api(`/admin/artifact-jobs/${job.jobId}`);
        if (res.status() === 200) csv = await res.text();
        return res.status();
      },
      { timeout: 30000 },
    )
    .toBe(200);
  expect(csv).toContain(participantName);
  expect(csv).toContain('Lotus Seven');
});

test('admin records payment from entry detail UI', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAsAdmin(page);
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(shared.eventId);
  await page
    .getByRole('row')
    .filter({ hasText: shared.participantName })
    .locator('button[data-entry-action]')
    .dblclick();
  const entryDetail = page.locator('.nb-entry-page');
  const detailTabs = entryDetail.getByRole('tablist', {
    name: 'Bereiche der Nennung',
  });
  await expect(entryDetail).toBeVisible();
  await expect(entryDetail).toContainText(shared.participant);

  // Stripe-enabled runs reach the ledger through the signed browser webhook;
  // the baseline Community smoke records a bank/manual payment here.
  await detailTabs.getByRole('tab', { name: /^Unterlagen\b/ }).click();
  const documents = entryDetail.getByRole('region', {
    name: 'Unterlagen und Zahlung',
    exact: true,
  });
  await expect(documents).toContainText('Startgeld');
  const stripeEnabled = Boolean(
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    process.env.STRIPE_PUBLISHABLE_KEY,
  );
  let dialog: ReturnType<typeof page.getByRole>;
  if (stripeEnabled) {
    await expect(documents).toContainText('Bezahlt');
    await expect(
      documents.getByRole('button', { name: 'Erstattung auslösen' }),
    ).toBeVisible();
    await documents
      .getByRole('button', { name: 'Erstattung auslösen' })
      .click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Erstattungsbetrag (EUR)').fill('1,00');
    await dialog
      .getByLabel('Grund für die Erstattung (für das Protokoll erforderlich)')
      .fill('Alpha E2E partial refund');
    await dialog.getByRole('button', { name: 'Erstattung auslösen' }).click();
    await expect(dialog).toHaveCount(0);
    await detailTabs.getByRole('tab', { name: 'Verlauf', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
      'Zahlung erstattet',
    );
  } else {
    await documents.getByRole('button', { name: 'Zahlung erfassen' }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel(/Betrag/)).toHaveValue('10,00');
    await dialog
      .getByLabel('Begründung (für das Protokoll erforderlich)')
      .fill('Alpha E2E payment');
    await dialog.getByRole('button', { name: 'Zahlung erfassen' }).click();
    await expect(entryDetail.locator('.nb-entry-properties')).toContainText(
      /Status\s*Bezahlt/i,
    );
    await expect(
      entryDetail.getByRole('button', { name: 'Zahlung erfassen' }),
    ).toHaveCount(0);
    await detailTabs.getByRole('tab', { name: 'Verlauf', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
      'Zahlung eingegangen',
    );
  }
  const detail = await request.fetch(
    `${apiBaseUrl}/admin/entries?eventId=${shared.eventId}`,
    { headers: await adminApiHeaders(page.context()) },
  );
  expect(await detail.text()).toMatch(
    stripeEnabled ? /"paidCents":900/ : /"paidCents":1000/,
  );

  await entryDetail.getByRole('button', { name: 'Klasse ändern' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Neue Klasse').selectOption({ label: 'Beta Class' });
  await dialog
    .getByLabel('Begründung (für das Protokoll erforderlich)')
    .fill('Alpha E2E class change');
  await dialog.getByRole('button', { name: 'Klasse ändern' }).click();
  await expect(entryDetail.locator('.nb-entry-identity')).toContainText(
    'Lotus Seven · Beta Class',
  );
  await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
    'Klasse geändert',
  );

  await entryDetail.getByRole('button', { name: 'Betrag anpassen' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Neuer Betrag/).fill('12,00');
  await dialog
    .getByLabel('Begründung (für das Protokoll erforderlich)')
    .fill('Alpha E2E amount correction');
  await dialog.getByRole('button', { name: 'Betrag anpassen' }).click();
  await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
    'Betrag angepasst',
  );

  await entryDetail.getByRole('button', { name: 'Notiz hinzufügen' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Sichtbarkeit').selectOption('internal');
  await dialog.getByLabel('Notiz').fill('Alpha internal note');
  await dialog.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
    'Alpha internal note',
  );
  await entryDetail.getByRole('button', { name: 'Notiz hinzufügen' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Sichtbarkeit').selectOption('driver');
  await dialog.getByLabel('Notiz').fill('Alpha driver note');
  await dialog.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
    'Fahrernotiz',
  );
  await expect(page.getByRole('region', { name: 'Verlauf' })).toContainText(
    'Alpha driver note',
  );

  await entryDetail.getByRole('button', { name: 'Nennung löschen …' }).click();
  dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Begründung (für das Protokoll erforderlich)')
    .fill('Alpha E2E delete');
  await dialog.getByRole('button', { name: 'Nennung löschen' }).click();
  await expect(entryDetail).toHaveCount(0);
  await expect(
    page.getByRole('row').filter({ hasText: 'Ada Lovelace' }),
  ).toHaveCount(0);
});
