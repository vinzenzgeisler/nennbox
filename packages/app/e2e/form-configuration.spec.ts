import { sendParticipantLink } from './support/participant-link-request.js';
import {
  expectParticipantReady,
  openParticipantSection,
} from './support/portal-navigation.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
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

test('form settings → participant requests a change → office accepts with mail and history', async ({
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
  await ensurePaymentRecipient(call);
  const suffix = randomUUID().slice(0, 8);
  const slug = `portal-${suffix}`;
  const address = `portal-${suffix}@example.test`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: 'Portal Rallye',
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
    baseCents: 5000,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  const terms = 'Ich akzeptiere die Teilnahmebedingungen des Portal-Tests.';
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
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(event.id);
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Teilnehmerbereich');
  await page
    .locator('summary')
    .filter({ hasText: /^Änderungsrechte nach Nennung$/ })
    .click();
  await page
    .getByLabel('Modell · Änderung nach Nennung')
    .selectOption('locked');
  await page
    .getByLabel('Modell · Änderung nach Nennung')
    .selectOption('approval');
  await page.getByLabel('Telefon · Änderung nach Nennung').selectOption('free');
  await page
    .getByRole('button', { name: 'Änderungen speichern', exact: true })
    .click();
  await expect(
    page.getByText('Einstellungen gespeichert.', { exact: true }),
  ).toBeVisible();
  await page.goto(`/events/${slug}/register`);
  await page.getByLabel('Klasse', { exact: true }).selectOption(klass.id);
  await page.getByRole('button', { name: /^Weiter:/ }).click();
  await page.getByLabel('Vorname', { exact: true }).fill('Fiona');
  await page.getByLabel('Nachname', { exact: true }).fill(`Fahrerin ${suffix}`);
  await page.getByLabel('Kontakt-E-Mail').fill(address);
  await page.getByLabel('Geburtsdatum').fill('1990-12-10');
  await page.getByRole('button', { name: /^Weiter:/ }).click();
  await page.getByLabel('Hersteller', { exact: true }).fill('Lancia');
  await page.getByLabel('Modell', { exact: true }).fill('Stratos');
  await page.getByRole('button', { name: /^Weiter:/ }).click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Weiter' }).click();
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
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`/events/${slug}/my-entry`);
  await expect(
    guest.getByRole('heading', { name: 'Zugang zu deinem Teilnehmerbereich' }),
  ).toBeVisible();
  await guest.getByLabel('E-Mail-Adresse').fill(address);
  await sendParticipantLink(
    guest,
    guest.getByRole('button', { name: 'Link per E-Mail erhalten' }),
  );
  await expect(guest.getByText('Bitte prüfe dein Postfach')).toBeVisible();
  const link = linkIn(
    await mailTo(request, address, '/my-entry#token='),
    '/my-entry#token=',
  );
  expect(link).toBeTruthy();
  await guest.goto(link);
  await expectParticipantReady(guest, 'Portal Rallye');
  expect(guest.url()).not.toContain('token=');
  await openParticipantSection(guest, 'entry');
  await guest.getByLabel('Modell', { exact: true }).fill('Delta');
  await guest.getByLabel('Telefon', { exact: true }).fill('+49 171 1234567');
  await guest
    .getByRole('button', { name: 'Änderungen speichern', exact: true })
    .click();
  await expect(
    guest.getByText('Deine Änderungen wurden eingereicht.', { exact: false }),
  ).toBeVisible();
  const pending = await call(
    `/admin/events/${event.id}/entry-changes?status=pending`,
    'GET',
  );
  expect(pending.items).toHaveLength(1);
  expect(pending.items[0]).toMatchObject({
    fieldKey: 'model',
    oldValue: 'Stratos',
    newValue: 'Delta',
  });
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(event.id);
  const row = page.getByRole('row').filter({ hasText: `Fahrerin ${suffix}` });
  const openEntry = row.getByRole('button', {
    name: new RegExp(`Fahrerin ${suffix}.*Lancia`),
  });
  // Selection may reopen a persisted-collapsed split. Let its layout settle before the double click.
  await openEntry.click();
  await expect(row).toHaveClass(/is-selected/);
  await expect(
    page.getByRole('complementary', { name: 'Nennungsvorschau' }),
  ).toBeVisible();
  await openEntry.dblclick();
  const detail = page.getByRole('region', {
    name: 'Nennung im Detail',
    exact: true,
  });
  await expect(detail).toBeVisible();
  await detail
    .getByRole('button', { name: 'Änderungsanfrage · Modell', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Änderungsanfrage · Modell', exact: true })
    .getByRole('button', { name: 'Übernehmen', exact: true })
    .click();
  await expect
    .poll(async () => {
      const result = await call(
        `/admin/entries/${pending.items[0].entryId}/changes`,
        'GET',
      );
      return result.items[0]?.status;
    })
    .toBe('accepted');
  await guest.reload();
  await expect(
    guest.getByText('Rallye · Lancia Delta', { exact: true }),
  ).toBeVisible();
  await detail.getByRole('tab', { name: /^Verlauf/ }).click();
  await expect(
    detail
      .getByRole('tabpanel', { name: 'Verlauf' })
      .getByText('Änderung übernommen: Modell', { exact: false }),
  ).toBeVisible();
  if (process.env.PORTAL_SCREENSHOT_DIR) {
    mkdirSync(process.env.PORTAL_SCREENSHOT_DIR, { recursive: true });
    for (const width of [390, 1024, 1440]) {
      await guest.setViewportSize({ width, height: 900 });
      await guest.screenshot({
        path: `${process.env.PORTAL_SCREENSHOT_DIR}/changes-${width}.png`,
        fullPage: true,
      });
    }
  }
  expect(await mailTo(request, address, 'Delta')).toContain('Delta');
  await guestContext.close();
});
