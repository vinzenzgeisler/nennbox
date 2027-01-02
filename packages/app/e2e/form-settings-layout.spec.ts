import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

test('settings › form: one line, one heading, notes at the field, form button by status', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAsAdmin(page);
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
  const slug = `form-${randomUUID().slice(0, 8)}`;
  await ensurePaymentRecipient(call);
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: 'Formular Layout Rallye',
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
  const terms = 'Ich akzeptiere die Teilnahmebedingungen des Formular-Tests.';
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
  const open = async () => {
    await page.goto('/app');
    await page
      .getByRole('combobox', { name: 'Veranstaltung' })
      .selectOption(event.id);
    await openProfileEntry(page, 'Einstellungen');
    await openSettingsCard(page, 'Formular');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Formular', exact: true }),
    ).toBeVisible();
  };
  await open();
  // Draft: no public form yet, so no button (a preview is a follow-up).
  await expect(page.getByRole('link', { name: 'Formular öffnen' })).toHaveCount(
    0,
  );

  // Hint sits directly under the "Geburtsdatum" row, not under the sections.
  const dobRow = page
    .locator('.nb-app-value-row')
    .filter({ hasText: /^Geburtsdatum/ });
  await expect(dobRow.locator('.nb-app-value-hint')).toHaveCount(0);
  await page
    .getByRole('radiogroup', { name: 'Geburtsdatum', exact: true })
    .locator('input[value="optional"]')
    .check({ force: true });
  await expect(dobRow.locator('.nb-app-value-hint')).toContainText(
    'Alter und Erziehungsberechtigte werden nur geprüft',
  );

  // One heading per section; neighbouring disclosures share one line.
  for (const title of [
    'Weitere Fahrerangaben',
    'Fahrzeug und Start',
    'Notfall und Gesundheit',
  ]) {
    const summary = page
      .locator('summary')
      .filter({ hasText: new RegExp(`^${title}$`) });
    await summary.click();
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
    await expect(
      page.getByRole('heading', { name: title, exact: true }),
    ).toHaveCount(0);
  }
  await expect(
    page
      .locator('details')
      .filter({ hasText: 'Notfall und Gesundheit' })
      .getByText('Änderungsrechte gelten nach dem Absenden'),
  ).toBeVisible();
  const [first, second] = await page
    .locator('details.nb-disclosure')
    .evaluateAll(
      (nodes) =>
        nodes
          .filter((node) => node.nextElementSibling?.matches('details'))
          .slice(0, 1)
          .map((node) => {
            const next = node.nextElementSibling!;
            return [
              getComputedStyle(node).borderBottomWidth,
              getComputedStyle(next).borderTopWidth,
              Math.round(
                next.getBoundingClientRect().top -
                  node.getBoundingClientRect().bottom,
              ),
            ];
          })[0] ?? [],
    );
  expect(first).toBe('1px');
  expect(second).toBe('0px');

  // Published event: the button opens the public form in a new tab.
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  await open();
  const link = page.getByRole('link', { name: 'Formular öffnen', exact: true });
  await expect(link).toHaveAttribute('href', `/events/${slug}/register`);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
});
