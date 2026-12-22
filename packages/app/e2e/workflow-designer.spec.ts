import { openProfileEntry, openSettingsCard } from './support/settings.js';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

test('workflow activation previews first and confirms the exact migration fingerprint', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  const headers = await adminApiHeaders(page.context());
  // An explicitly selected disposable fixture can exercise migration of populated entries.
  // Normal suite runs create their own event, never repinning another spec's entries.
  let eventName = process.env.NENNBOX_WORKFLOW_EVENT;
  if (!eventName) {
    eventName = 'Workflow E2E ' + randomUUID().slice(0, 8);
    const created = await page.request.post('/admin/events/setup', {
      headers,
      data: {
        event: {
          slug: 'workflow-' + randomUUID(),
          name: eventName,
          startsOn: '2027-06-01',
          endsOn: '2027-06-02',
        },
        classes: [
          {
            name: 'Historische Motorräder',
            code: 'MOTO',
            vehicleType: 'motorcycle',
            price: {
              baseCents: 2500,
              additionalEntryAdjustmentCents: 0,
              earlyBirdDeadline: null,
              earlyBirdDiscountCents: 0,
            },
          },
        ],
        terms: [],
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    await page.reload();
  }
  await page
    .getByRole('combobox', { name: 'Veranstaltung', exact: true })
    .selectOption({ label: eventName });
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Nennungsablauf');
  await expect(
    page.getByRole('heading', { name: 'Nennungsstatus', exact: true }),
  ).toBeVisible();

  const endpoint = /\/admin\/events\/[^/]+\/registration-workflow$/;
  const writes: string[] = [];
  page.on('request', (request) => {
    if (
      endpoint.test(new URL(request.url()).pathname) &&
      request.method() === 'PUT'
    )
      writes.push(request.url());
  });
  const initialResponse = await page.request.get(
    '/admin/events/' +
      (await page
        .getByRole('combobox', { name: 'Veranstaltung', exact: true })
        .inputValue()) +
      '/registration-workflow',
  );
  expect(initialResponse.ok()).toBe(true);
  const initial = await initialResponse.json();
  await page
    .getByRole('button', { name: 'Status 1 bearbeiten', exact: true })
    .click();
  const label = 'Offen · geprüft';
  await page.getByLabel('Status 1 Bezeichnung', { exact: true }).fill(label);
  await page
    .getByLabel('Status 1 Mail-Vorlage', { exact: true })
    .selectOption('accepted');
  await page
    .getByLabel('Status 1 Mail-Vorlage', { exact: true })
    .selectOption('');
  const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (evidence) {
    mkdirSync(evidence, { recursive: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await page.screenshot({
        path: evidence + '/workflow-' + width + '.png',
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  await page
    .getByLabel('Begründung für die Aktivierung', { exact: true })
    .fill('Browserprüfung der expliziten Ablaufumstellung');
  const previewResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/registration-workflow/preview') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Ablauf prüfen und aktivieren', exact: true })
    .click();
  const preview = await previewResponse;
  expect(preview.ok(), await preview.text()).toBe(true);
  const plan = await preview.json();
  expect(plan.errors).toEqual([]);
  expect(plan.fingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(plan.expectedRevisionId).toBe(initial.id);
  if (process.env.NENNBOX_WORKFLOW_EVENT)
    expect(plan.affectedEntries).toBeGreaterThan(0);
  await expect(
    page.getByRole('heading', { name: 'Umstellung bestätigen', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(plan.affectedEntries + ' Nennungen betroffen.', {
      exact: true,
    }),
  ).toBeVisible();
  expect(writes).toEqual([]);
  const unchanged = await page.request.get(initialResponse.url());
  expect((await unchanged.json()).id).toBe(initial.id);
  if (evidence)
    await page.screenshot({
      path: evidence + '/workflow-confirmation.png',
      fullPage: true,
    });

  const activationResponse = page.waitForResponse(
    (response) =>
      endpoint.test(new URL(response.url()).pathname) &&
      response.request().method() === 'PUT',
  );
  await page
    .getByRole('button', {
      name: 'Umstellung bestätigen und aktivieren',
      exact: true,
    })
    .click();
  const activated = await activationResponse;
  expect(activated.ok(), await activated.text()).toBe(true);
  expect(activated.request().postDataJSON()).toMatchObject({
    expectedRevisionId: initial.id,
    reason: 'Browserprüfung der expliziten Ablaufumstellung',
    migration: {
      expectedAffectedEntries: plan.affectedEntries,
      expectedFingerprint: plan.fingerprint,
    },
  });
  expect(writes).toHaveLength(1);
  const revision = await activated.json();
  expect(revision.id).not.toBe(initial.id);
  expect(revision.version).toBe(initial.version + 1);
  expect(revision.workflow.statuses[0].labels.de).toBe(label);
  await expect(
    page.getByText(
      'Version ' + revision.version + ' des Nennungsablaufs aktiviert.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Umstellung bestätigen', exact: true }),
  ).toHaveCount(0);
  const persisted = await page.request.get(initialResponse.url());
  expect((await persisted.json()).id).toBe(revision.id);
});
