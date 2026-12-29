import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { openEventSetup, signInAsAdmin } from './support/admin-session.js';

test('first-admin onboarding persists a draft, retries lost responses and templates the next event', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Simulate the empty installation's event index; all writes and subsequent reads
  // use the real API and throwaway database.
  await page.route('**/admin/events', async (route) => {
    await route.fulfill({ json: [] });
  });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Wie heißt eure Veranstaltung?' }),
  ).toBeVisible();
  await page.unroute('**/admin/events');
  const suffix = randomUUID().slice(0, 8);
  const title = `Onboarding ${suffix}`;
  // Named actions replace the old generic button; all save/retry assertions remain.
  await expect(
    page.getByRole('navigation', { name: 'Einrichtungsschritte' }),
  ).toContainText('Veranstaltung');
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1');
  await page.getByLabel('Name der Veranstaltung').fill(title);
  await page.getByLabel('Beginn', { exact: true }).fill('2027-07-01');
  await page.getByLabel('Ende', { exact: true }).fill('2027-07-02');
  await page
    .getByRole('button', { name: 'Weiter zu Klassen', exact: true })
    .click();
  await page.getByLabel('Klassenname').fill('Offene Klasse');
  await page.getByLabel('Kürzel', { exact: true }).fill('OFFEN');
  await page.getByLabel('Startgeld in Euro').fill('37,50');
  await page.getByLabel('Kapazität Klasse 1').fill('42');
  await page
    .getByRole('button', { name: 'Weiter zur Zahlung', exact: true })
    .click();
  await page.getByLabel('Name des Zahlungsempfängers').fill('MSC Test');
  await page.getByLabel('IBAN', { exact: true }).fill('DE89370400440532013000');
  await page
    .getByRole('button', { name: 'Weiter zur Prüfung', exact: true })
    .click();
  let creates = 0;
  await page.route(
    '**/admin/events/setup',
    async (route) => {
      creates++;
      await route.fetch(); // Commit, then deliberately lose the response.
      await route.abort('failed');
    },
    { times: 1 },
  );
  await page.route(
    '**/admin/events/*/registration-form-config',
    async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({
          status: 503,
          json: { error: 'Payment save unavailable' },
        });
      } else await route.continue();
    },
    { times: 1 },
  );
  await page
    .getByRole('button', { name: 'Veranstaltung anlegen', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText(
    'Payment save unavailable',
  );
  await expect(
    page.getByText('Der Entwurf ist bereits angelegt.', { exact: false }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Veranstaltung anlegen', exact: true })
    .click();
  await expect(page).toHaveURL(/\/app\/events\/[^/]+\/settings\/setup$/);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(title);
  expect(creates).toBe(1);
  await page.reload();
  await openEventSetup(page);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(title);
  await expect(page.getByLabel('Startgeld in Euro')).toHaveValue('37,50');
  await page
    .getByRole('button', { name: 'Neue Veranstaltung einrichten' })
    .click();
  await expect(page.getByLabel('Name der Veranstaltung')).toHaveValue('');
  await expect(page.getByLabel('Beginn', { exact: true })).toHaveValue('');
  await page.getByLabel('Name der Veranstaltung').fill(`Folge ${suffix}`);
  await page.getByLabel('Beginn', { exact: true }).fill('2028-07-01');
  await page.getByLabel('Ende', { exact: true }).fill('2028-07-02');
  await page
    .getByRole('button', { name: 'Weiter zu Klassen', exact: true })
    .click();
  await expect(page.getByLabel('Klassenname')).toHaveValue('Offene Klasse');
  await expect(page.getByLabel('Startgeld in Euro')).toHaveValue('37,50');
  await expect(page.getByLabel('Kapazität Klasse 1')).toHaveValue('42');
  await page.setViewportSize({ width: 1024, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1024);
  await page
    .getByRole('button', { name: 'Weiter zur Zahlung', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Weiter zur Prüfung', exact: true })
    .click();
  const response = page.waitForResponse(
    (response) =>
      response.url().endsWith('/admin/events/setup') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Veranstaltung anlegen', exact: true })
    .click();
  const created = (await (await response).json()) as {
    id: string;
    status: string;
  };
  expect(created.status).toBe('draft');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
    `Folge ${suffix}`,
  );
  const overview = (await page.evaluate(
    async (id) => (await fetch(`/admin/events/${id}/overview`)).json(),
    created.id,
  )) as { statuses: Record<string, number> };
  expect(
    Object.values(overview.statuses).reduce((sum, count) => sum + count, 0),
  ).toBe(0);
  await expect(
    page
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('button', { name: 'Nennungsablauf', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: 'Nennungsablauf', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Nennungsablauf', exact: true }),
  ).toBeVisible();
});

test('phone shows setup hint instead of the onboarding assistant', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/admin/events', (route) => route.fulfill({ json: [] }));
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Am Computer einrichten' }),
  ).toBeVisible();
  await expect(page.getByLabel('Name der Veranstaltung')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Weiter/ })).toHaveCount(0);
});
