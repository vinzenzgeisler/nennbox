import { expect, test, type APIRequestContext } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

const api = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://127.0.0.1:8025';

async function mailTo(
  request: APIRequestContext,
  address: string,
  marker: string,
) {
  let content = '';
  await expect
    .poll(
      async () => {
        const list = await request.get(`${mailpit}/api/v1/messages`);
        if (!list.ok()) return false;
        for (const message of (
          (await list.json()) as { messages?: Array<{ ID: string }> }
        ).messages ?? []) {
          if (!JSON.stringify(message).includes(address)) continue;
          const full = await request.get(
            `${mailpit}/api/v1/message/${message.ID}`,
          );
          const body = (await full.json()) as { Text?: string; HTML?: string };
          const candidate = `${body.Text ?? ''}\n${body.HTML ?? ''}`;
          if (candidate.includes(marker)) {
            content = candidate;
            return true;
          }
        }
        return false;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  return content;
}
const linkIn = (text: string, marker: string) =>
  text.match(new RegExp(`https?://[^\\s"<>]*${marker}[^\\s"<>]*`))?.[0] ?? '';

// #291: The personal link inside a participant mail opens the portal directly,
// works more than once (mail scanners following GET consume nothing), and
// "überall abmelden" ends every session of the registration.
test('personal mail link opens the portal twice and sign-out-everywhere ends both sessions', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  const call = async (
    path: string,
    method: string,
    data?: unknown,
    status = 200,
  ) => {
    const response = await request.fetch(`${api}${path}`, {
      method,
      headers: {
        ...(await adminApiHeaders(page.context())),
        'content-type': 'application/json',
      },
      ...(data === undefined ? {} : { data }),
    });
    expect(
      response.status(),
      `${method} ${path}: ${await response.text()}`,
    ).toBe(status);
    return response.json();
  };
  const suffix = randomUUID().slice(0, 8);
  const slug = `plink-${suffix}`;
  const address = `plink-${suffix}@example.test`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: 'Persönliche-Link-Rallye',
      startsOn: '2027-06-01',
      endsOn: '2027-06-02',
    },
    201,
  );
  const klass = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Rallye',
      code: 'RAL',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: null,
      closed: false,
    },
    201,
  );
  await call(`/admin/events/${event.id}/pricing/${klass.id}`, 'PUT', {
    baseCents: 0,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  const terms = 'Ich akzeptiere die Teilnahmebedingungen des Link-Tests.';
  await call(`/admin/events/${event.id}/consents`, 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text: terms,
        hash: createHash('sha256').update(terms).digest('hex'),
        required: true,
      },
    ],
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  await page.goto(`/events/${slug}/register`);
  await page.getByLabel('Vorname', { exact: true }).fill('Fiona');
  await page.getByLabel('Nachname', { exact: true }).fill(`Link ${suffix}`);
  await page.getByLabel('Kontakt-E-Mail').fill(address);
  await page.getByLabel('Geburtsdatum').fill('1990-12-10');
  await page
    .getByRole('button', { name: 'Weiter zu Startmeldungen', exact: true })
    .click();
  await page.getByLabel('Klasse').selectOption(klass.id);
  await page.getByLabel('Hersteller', { exact: true }).fill('Lancia');
  await page.getByLabel('Modell', { exact: true }).fill('Stratos');
  await page
    .getByRole('button', { name: 'Weiter zur Prüfung', exact: true })
    .click();
  for (const consent of await page.getByRole('checkbox').all())
    await consent.check();
  await page.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await page.getByLabel('Später bezahlen').check();
  const submitted = page.waitForResponse(
    (response) =>
      response.url().includes('/registration/submissions') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Nennung absenden' }).click();
  expect((await submitted).status()).toBe(202);
  const verification = linkIn(
    await mailTo(request, address, '/registration/verify'),
    '/registration/verify',
  );
  await page.goto(verification);
  await expect(page.getByRole('status')).toContainText('E-Mail bestätigt');
  // The personal link arrives by mail; its token sits in the URL fragment.
  const requestLink = await request.post(
    `${api}/public/driver-portal/request`,
    {
      data: { eventSlug: slug, email: address, locale: 'de' },
    },
  );
  expect(requestLink.status()).toBe(200);
  const link = linkIn(
    await mailTo(request, address, '/my-entry#token='),
    '/my-entry#token=',
  );
  expect(link).toContain('#token=');
  // First open: the SPA redeems the fragment, drops it from the URL and
  // shows the authenticated portal.
  const first = await (await browser.newContext()).newPage();
  await first.goto(link);
  await expect(
    first.getByRole('heading', { level: 1, name: 'Persönliche-Link-Rallye' }),
  ).toBeVisible({ timeout: 60_000 });
  expect(new URL(first.url()).hash).toBe('');
  await expect(
    first.getByRole('button', { name: 'Abmelden', exact: true }),
  ).toBeVisible();
  // Second open of the same mailed link (a forwarded copy, a second device, a
  // mail scanner that followed it earlier): still a full session of its own.
  const second = await (await browser.newContext()).newPage();
  await second.goto(link);
  await expect(
    second.getByRole('heading', { level: 1, name: 'Persönliche-Link-Rallye' }),
  ).toBeVisible({ timeout: 60_000 });
  // "Überall abmelden" in the first session kills every credential of the
  // registration, so the second session is gone after a reload.
  await first.getByRole('button', { name: 'Überall abmelden' }).click();
  await expect(
    first.getByRole('heading', { name: 'Persönlichen Link anfordern' }),
  ).toBeVisible();
  await second.reload();
  await expect(
    second.getByRole('heading', { name: 'Persönlichen Link anfordern' }),
  ).toBeVisible();
});
