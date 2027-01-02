import { sendParticipantLink } from './support/participant-link-request.js';
import {
  expectParticipantReady,
  openParticipantSection,
} from './support/portal-navigation.js';
import {
  continueRegistration,
  passOptionalRegistrationSteps,
  startRegistration,
} from './support/registration-navigation.js';
import { assertLegalLinks } from './support/legal-links.js';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
const shots = process.env.PORTAL_SCREENSHOT_DIR;
async function shoot(page: Page, name: string, now?: Date) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  for (const width of [1440, 1024, 390]) {
    const context = await page
      .context()
      .browser()!
      .newContext({
        storageState: await page.context().storageState(),
        viewport: { width, height: 900 },
        isMobile: width === 390,
        hasTouch: width === 390,
        locale: 'de-DE',
      });
    const screen = await context.newPage();
    if (now) await screen.clock.setFixedTime(now);
    await screen.goto(page.url());
    await screen.getByRole('heading', { level: 1 }).waitFor();
    await expect(screen.getByText('Deine Nennung wird geladen …')).toBeHidden();
    await screen.screenshot({
      path: `${shots}/${name}-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    expect(
      await screen.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    for (const id of [
      'portal-tasks',
      'portal-starts',
      'portal-data',
      'portal-payment',
      'portal-messages',
    ]) {
      const target = screen.locator(`#${id}`);
      if (await target.count()) {
        await target.scrollIntoViewIfNeeded();
        await screen.screenshot({
          path: `${shots}/${name}-${id}-${width}.png`,
          animations: 'disabled',
        });
      }
    }
    const edit = screen.locator('.driver-portal-edit').first();
    if (await edit.count()) {
      await edit.locator('summary').click();
      await edit.scrollIntoViewIfNeeded();
      await screen.screenshot({
        path: `${shots}/${name}-changes-${width}.png`,
        animations: 'disabled',
      });
    }
    await context.close();
  }
}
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

test('driver requests a Mailpit link, uploads a document, and the office sees it', async ({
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
      languages: ['de', 'en'],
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
    baseCents: 5000,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  const terms = 'Ich akzeptiere die Teilnahmebedingungen des Portal-Tests.';
  const englishTerms = 'I accept the participation terms for the portal test.';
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
      {
        key: 'participation',
        version: '1',
        language: 'en',
        text: englishTerms,
        hash: createHash('sha256').update(englishTerms).digest('hex'),
        required: true,
      },
    ],
  });
  await call(`/admin/events/${event.id}/entry-document-types`, 'PUT', {
    types: [
      {
        key: 'vehicle-registration',
        name: 'Fahrzeugschein',
        required: true,
        hint: null,
      },
    ],
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  await page.goto(`/events/${slug}/register`);
  await assertLegalLinks(page, '.registration-site-footer');
  await startRegistration(page, klass.id);
  await page.getByLabel('Vorname', { exact: true }).fill('Fiona');
  await page.getByLabel('Nachname', { exact: true }).fill(`Fahrerin ${suffix}`);
  await page.getByLabel('Kontakt-E-Mail').fill(address);
  await page.getByLabel('Geburtsdatum').fill('1990-12-10');
  await continueRegistration(page, 'Fahrer');
  await page.getByLabel('Hersteller', { exact: true }).fill('Lancia');
  await page.getByLabel('Modell', { exact: true }).fill('Stratos');
  await continueRegistration(page, 'Fahrzeug');
  await passOptionalRegistrationSteps(page, 'Bestätigungen');
  for (const consent of await page.getByRole('checkbox').all()) {
    await consent.check();
  }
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
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`/events/${slug}/my-entry`);
  await expect(
    guest.getByRole('heading', { name: 'Zugang zu deinem Teilnehmerbereich' }),
  ).toBeVisible();
  await shoot(guest, 'request');
  await guest.getByLabel('E-Mail-Adresse').fill(address);
  await sendParticipantLink(
    guest,
    guest.getByRole('button', { name: 'Link per E-Mail erhalten' }),
  );
  await expect(guest.getByText('Bitte prüfe dein Postfach')).toBeVisible();
  await expect(guest.getByText(address).first()).toBeVisible();
  await expect(
    guest.getByRole('button', { name: /Erneut schicken in/ }),
  ).toBeDisabled();
  if (shots) {
    for (const width of [1440, 1024, 390]) {
      await guest.setViewportSize({ width, height: 900 });
      await guest.screenshot({ path: `${shots}/request-sent-${width}.png` });
    }
    await guest.setViewportSize({ width: 1280, height: 720 });
  }
  const link = linkIn(
    await mailTo(request, address, '/my-entry#token='),
    '/my-entry#token=',
  );
  expect(link).toBeTruthy();
  await guest.goto(link);
  await expectParticipantReady(guest, 'Portal Rallye');
  expect(guest.url()).not.toContain('token=');
  await expect(
    guest.getByRole('heading', { name: 'Fahrzeugschein', exact: true }),
  ).toBeVisible();
  await assertLegalLinks(guest, '.nb-participant-footer');
  await shoot(guest, 'portal-before-upload');
  await openParticipantSection(guest, 'documents');
  await guest
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'fahrzeugschein.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 portal document'),
    });
  await expect(guest.getByText('Unterlage hochgeladen.')).toBeVisible();
  await expect(guest.getByText('Eingegangen')).toBeVisible();
  await shoot(guest, 'portal-uploaded');
  await guest.clock.setFixedTime(new Date('2028-01-01T12:00:00Z'));
  await guest.reload();
  await expect(
    guest.getByText('Die Veranstaltung ist beendet', { exact: true }),
  ).toBeVisible();
  await expect(
    guest.getByText('Dein Status und Zahlungsstand bleiben hier sichtbar.', {
      exact: false,
    }),
  ).toBeVisible();
  await shoot(guest, 'portal-after-event', new Date('2028-01-01T12:00:00Z'));
  await guest.clock.setFixedTime(new Date());
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption(event.id);
  await expect(page).toHaveURL(
    new RegExp('/app/events/' + slug + '/entries(?:\\?|$)'),
  );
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
    .getByRole('tablist', { name: 'Bereiche der Nennung' })
    .getByRole('tab', { name: /^Unterlagen/ })
    .click();
  const documents = detail.getByRole('region', {
    name: 'Unterlagen und Zahlung',
  });
  await expect(documents.getByText('Fahrzeugschein')).toBeVisible();
  await expect(documents.getByText('Hochgeladen')).toBeVisible();
  await openParticipantSection(guest, 'entry');
  await guest
    .getByLabel('Sprache', { exact: true })
    .locator('visible=true')
    .selectOption('en');
  await expect(
    guest.getByRole('heading', { name: 'Your entry', exact: true }),
  ).toBeVisible();
  await guest
    .getByLabel('Language', { exact: true })
    .locator('visible=true')
    .selectOption('de');
  await guest
    .getByRole('button', { name: 'Nennung zurückziehen', exact: true })
    .click();
  const withdrawDialog = guest.getByRole('dialog');
  await expect(withdrawDialog).toContainText(
    'Weitere Nennungen bleiben bestehen',
  );
  await withdrawDialog
    .getByRole('button', { name: 'Ja, zurückziehen', exact: true })
    .click();
  await expect(
    guest.getByRole('button', {
      name: 'Gesundheitsdaten löschen',
      exact: true,
    }),
  ).toBeVisible();
  await guest.reload();
  await expect(
    guest.getByRole('button', {
      name: 'Gesundheitsdaten löschen',
      exact: true,
    }),
  ).toBeVisible();
  await expect(guest.locator('.driver-portal-nav')).toHaveCount(0);
  await shoot(guest, 'erasure-only-reloaded');
  await guest
    .getByRole('button', { name: 'Gesundheitsdaten löschen', exact: true })
    .click();
  await expect(guest.locator('p[role="status"]')).toContainText(
    'Deine Gesundheitsdaten wurden gelöscht.',
  );
  await guestContext.close();
});
