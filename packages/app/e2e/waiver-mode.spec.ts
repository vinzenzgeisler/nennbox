import { createHash, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

// #421: the waiver procedure is a per-event setting; "Was fehlt", the row menu and the
// selection bar record the paper waiver in one click. Own event and own addresses per run.

const berlinToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
    new Date(),
  );

async function waiverFixture(page: Page, startsOn: string, label: string) {
  const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
  const headers = await adminApiHeaders(page.context());
  const call = async (
    path: string,
    method = 'GET',
    data?: unknown,
    status = 200,
  ) => {
    const response = await page.request.fetch(`${api}${path}`, {
      method,
      headers,
      ...(data === undefined ? {} : { data }),
    });
    expect(response.status(), await response.text()).toBe(status);
    return response.json();
  };
  await ensurePaymentRecipient(call);
  const suffix = randomUUID();
  const slug = `waiver-${suffix}`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      languages: ['de'],
      slug,
      name: `Haftverzicht ${label}`,
      startsOn,
      endsOn: startsOn,
    },
    201,
  );
  const klass = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Testklasse',
      code: 'TEST',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: 10,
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
  const text = 'Ich akzeptiere die Teilnahmebedingungen des Haftverzichttests.';
  const hash = createHash('sha256').update(text).digest('hex');
  await call(`/admin/events/${event.id}/consents`, 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text,
        hash,
        required: true,
      },
    ],
  });
  await call(`/admin/events/${event.id}/registration-form-config`, 'PUT', {
    payments: {
      onlineEnabled: false,
      onlineMethods: [],
      bankTransfer: true,
      onSite: true,
    },
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  const organization = await call('/admin/organization');
  const lastNames: string[] = [];
  for (const [index, first] of ['Anna', 'Bernd'].entries()) {
    const lastName = `Haft${label}${index}${suffix.slice(0, 6)}`;
    lastNames.push(lastName);
    await call(
      `/public/organizations/${organization.id}/events/${slug}/registration/submissions`,
      'POST',
      {
        submissionId: randomUUID(),
        formVersion: '1.0',
        language: 'de',
        eventSlug: slug,
        person: {
          firstName: first,
          lastName,
          email: `waiver-${label}-${index}-${suffix}@example.test`,
          dateOfBirth: '1990-01-01',
        },
        entries: [
          {
            classId: klass.id,
            vehicle: {
              make: 'Lancia',
              model: 'Stratos',
              year: 1974,
              registration: null,
            },
          },
        ],
        consents: [
          { key: 'participation', version: '1', hash, accepted: true },
        ],
      },
      202,
    );
  }
  return { eventId: event.id as string, lastNames };
}

async function chooseWaiverMode(page: Page, eventId: string, label: RegExp) {
  await page.goto(`/app?eventId=${eventId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Druck');
  const modes = page.getByRole('group', {
    name: 'Wie wird der Haftverzicht behandelt?',
  });
  await expect(modes.getByRole('radio')).toHaveCount(3);
  await modes.getByRole('radio', { name: label }).check();
  await page
    .getByRole('button', { name: 'Druckeinstellungen speichern' })
    .click();
  await expect(page.getByText('Druckeinstellungen gespeichert.')).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByRole('group', { name: 'Wie wird der Haftverzicht behandelt?' })
      .getByRole('radio', { name: label }),
  ).toBeChecked();
}

async function openEntry(page: Page, eventId: string, lastName: string) {
  await page.goto(`/app?eventId=${eventId}`);
  const row = page.locator('.nb-entry-list-row').filter({ hasText: lastName });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.locator('[data-entry-action]').dblclick();
  const detail = page.locator('.nb-entry-page');
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('tab')).toHaveCount(4);
  return detail.getByRole('button', { name: /Haftverzicht fehlt/ });
}

const ON_SITE = /Vor Ort unterschreiben/;
const ADVANCE = /Vorab zum Ausdrucken/;
const OFF = /Nicht nachhalten/;

test('waiver procedure: three modes, one-click receipt with undo, bulk receipt', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400)
      errors.push(`${response.status()} ${response.url()}`);
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAsAdmin(page);
  const future = await waiverFixture(page, '2037-06-01', 'Vorab');
  const today = await waiverFixture(page, berlinToday(), 'Heute');

  // on_site: before the event day the waiver is not missing yet.
  await chooseWaiverMode(page, future.eventId, ON_SITE);
  let waiverRow = await openEntry(page, future.eventId, future.lastNames[0]!);
  await expect(waiverRow).toHaveCount(0);

  // advance: open until the receipt is recorded; one click marks it, undo reverts it.
  await chooseWaiverMode(page, future.eventId, ADVANCE);
  waiverRow = await openEntry(page, future.eventId, future.lastNames[0]!);
  await expect(waiverRow).toContainText('Als unterschrieben markieren');
  await waiverRow.click();
  await expect(
    page.getByText('Haftverzicht als unterschrieben markiert'),
  ).toBeVisible();
  await expect(waiverRow).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Haftverzicht zurückgenommen')).toBeVisible();
  await page.reload();
  await expect(waiverRow).toBeVisible();

  // Row menu and selection bar for both entries.
  await page.goto(`/app?eventId=${future.eventId}`);
  const rows = page.locator('.nb-entry-list-row');
  await expect(rows).toHaveCount(2, { timeout: 15_000 });
  await rows.first().locator('.nb-menu summary').click();
  await expect(
    page
      .locator('.nb-menu[open]')
      .getByRole('menuitem', { name: 'Haftverzicht erhalten' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  for (const lastName of future.lastNames)
    await page
      .getByRole('checkbox', { name: new RegExp(`${lastName} auswählen`) })
      .check();
  const bar = page.getByRole('region', { name: 'Massenaktionen' });
  await expect(bar).toContainText('2 von 2 ausgewählt');
  await bar
    .getByRole('button', { name: 'Haftverzicht erhalten (2 von 2)' })
    .click();
  await expect(
    page.getByText('2 Haftverzichte als unterschrieben markiert'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Haftverzicht erhalten \(/ }),
  ).toHaveCount(0);

  // on_site on the event day: due, then off: gone.
  waiverRow = await openEntry(page, today.eventId, today.lastNames[0]!);
  await expect(waiverRow).toBeVisible();
  await chooseWaiverMode(page, today.eventId, OFF);
  waiverRow = await openEntry(page, today.eventId, today.lastNames[0]!);
  await expect(waiverRow).toHaveCount(0);
  await page.goto(`/app?eventId=${today.eventId}`);
  await page
    .locator('.nb-entry-list-row')
    .first()
    .locator('.nb-menu summary')
    .click();
  await expect(
    page
      .locator('.nb-menu[open]')
      .getByRole('menuitem', { name: 'Haftverzicht erhalten' }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});
