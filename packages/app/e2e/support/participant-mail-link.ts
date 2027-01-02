import { requestParticipantLink } from './participant-link-request.js';
import {
  continueRegistration,
  passOptionalRegistrationSteps,
  startRegistration,
} from './registration-navigation.js';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { adminApiHeaders, signInAsAdmin } from './admin-session.js';
import { ensurePaymentRecipient } from './payment-recipient.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';

export async function mailTo(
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

type Call = (
  path: string,
  method: string,
  data?: unknown,
  status?: number,
) => Promise<{ id: string } & Record<string, unknown>>;

/**
 * Opens a free event, registers one driver through the public form (with an
 * address when asked) and returns the personal link from the mail.
 */
export async function registerAndMailLink(
  page: Page,
  request: APIRequestContext,
  withAddress: boolean,
) {
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  const call: Call = async (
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
  await ensurePaymentRecipient(call);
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
      languages: ['de'],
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
  if (withAddress)
    await call(`/admin/events/${event.id}/registration-form-config`, 'PUT', {
      fields: {
        street: { state: 'optional' },
        postalCode: { state: 'optional' },
        city: { state: 'optional' },
      },
    });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  await page.goto(`/events/${slug}/register`);
  await startRegistration(page, klass.id);
  await page.getByLabel('Vorname', { exact: true }).fill('Fiona');
  await page.getByLabel('Nachname', { exact: true }).fill(`Link ${suffix}`);
  await page.getByLabel('Kontakt-E-Mail').fill(address);
  await page.getByLabel('Geburtsdatum').fill('1990-12-10');
  if (withAddress) {
    await page.getByLabel('Straße und Hausnummer').fill('Rennweg 7');
    await page.getByLabel('PLZ').fill('70173');
    await page.getByLabel('Ort', { exact: true }).fill('Stuttgart');
  }
  await continueRegistration(page, 'Fahrer');
  await page.getByLabel('Hersteller', { exact: true }).fill('Lancia');
  await page.getByLabel('Modell', { exact: true }).fill('Stratos');
  await continueRegistration(page, 'Fahrzeug');
  await passOptionalRegistrationSteps(page, 'Bestätigungen');
  for (const consent of await page.getByRole('checkbox').all())
    await consent.check();
  await continueRegistration(page, 'Bestätigungen');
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
  const requestLink = await requestParticipantLink(request, api, {
    eventSlug: slug,
    email: address,
    locale: 'de',
  });
  expect(requestLink.status()).toBe(200);
  const link = linkIn(
    await mailTo(request, address, '/my-entry#token='),
    '/my-entry#token=',
  );
  expect(link).toContain('#token=');
  return { link, address, name: 'Persönliche-Link-Rallye' };
}
