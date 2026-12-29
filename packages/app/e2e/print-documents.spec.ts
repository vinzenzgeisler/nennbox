import { expect, test } from '@playwright/test';

const eventId = '22222222-2222-4222-8222-222222222222';
const entryId = '11111111-1111-4111-8111-111111111111';
const jobId = '33333333-3333-4333-8333-333333333333';
const fixture = '/e2e/fixtures/print-documents.html';

const waiverProjection = (received: boolean) => ({
  dimensions: [
    {
      key: 'waiver',
      value: received ? 'f_signed' : 'f_pending',
      label: {
        de: received ? 'F · Unterschrieben' : 'F · Ausstehend',
        en: received ? 'F · Signed' : 'F · Pending',
      },
      meaning: received ? 'done' : 'missing',
      required: true,
      nextAction: null,
    },
  ],
  documents: { complete: received ? 1 : 0, total: 1 },
  hints: [],
});

test('bulk filters, all entries, single PDFs, settings, receipt and download', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const requests: Array<{
    kind: string;
    filters?: Record<string, unknown>;
    entryId?: string;
  }> = [];
  let settings = {
    waiverText: 'Unveränderter Text des Vereins.',
    stations: ['paperwork', 'technical', 'transponder'],
    fields: ['startNumber', 'class', 'vehicle', 'driver', 'orgaCode'],
  };
  let received = false;
  await page.route('**/admin/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/print-settings')) {
      if (request.method() === 'PUT') settings = request.postDataJSON();
      return route.fulfill({ json: settings });
    }
    if (path.endsWith('/print-documents')) {
      expect(request.headers()['idempotency-key']).toBeTruthy();
      requests.push(request.postDataJSON());
      return route.fulfill({ status: 202, json: { jobId, status: 'running' } });
    }
    if (path.endsWith('/status'))
      return route.fulfill({ json: { status: 'finished' } });
    if (path.endsWith('/download'))
      return route.fulfill({
        contentType: 'application/pdf',
        body: '%PDF-1.4\n%%EOF',
      });
    if (path.endsWith('/waiver')) {
      received = request.postDataJSON().received;
      return route.fulfill({ json: { waiverReceived: received } });
    }
    if (path === `/admin/entries/${entryId}`)
      return route.fulfill({
        json: {
          id: entryId,
          eventId,
          organizationId: eventId,
          classId: eventId,
          registrationGroupId: eventId,
          driverPersonId: entryId,
          vehicleId: entryId,
          requestedStartNumber: null,
          priceSnapshotVersion: null,
          formSnapshotVersion: null,
          deletedAt: null,
          deletionReason: null,
          acceptanceStatus: 'accepted',
          verificationStatus: 'verified',
          waiverReceived: received,
          statusProjection: waiverProjection(received),
          createdAt: '2026-01-01T00:00:00Z',
        },
      });
    return route.fulfill({ status: 404 });
  });
  await page.goto(fixture);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  const bulkTrigger = page
    .getByRole('region', { name: 'Ausdrucke', exact: true })
    .first();
  await bulkTrigger
    .getByRole('button', { name: 'Drucken', exact: true })
    .click();
  const bulk = page.getByRole('dialog', { name: 'Drucken', exact: true });
  const single = page
    .getByRole('region', { name: 'Ausdrucke', exact: true })
    .nth(1);
  await bulk
    .getByRole('combobox', { name: 'Druckumfang' })
    .selectOption('filtered');
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect(
    bulk.getByRole('button', { name: 'Haftverzicht herunterladen' }),
  ).toBeVisible();
  expect(requests[0]).toEqual({
    kind: 'waiver_pdf',
    filters: { search: 'Thomas Berger' },
  });
  const download = page.waitForEvent('download', { timeout: 30_000 });
  await bulk
    .getByRole('button', { name: 'Haftverzicht herunterladen' })
    .click();
  expect((await download).suggestedFilename()).toContain('haftverzicht');
  await bulk
    .getByRole('combobox', { name: 'Druckumfang' })
    .selectOption('accepted');
  await expect(
    bulk.getByRole('button', { name: 'Haftverzicht herunterladen' }),
  ).toHaveCount(0);
  await bulk
    .getByRole('combobox', { name: 'Dokument', exact: true })
    .selectOption('stamp_card_pdf');
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect(
    bulk.getByRole('button', { name: 'Stempelkarten herunterladen' }),
  ).toBeVisible();
  expect(requests[1]).toEqual({ kind: 'stamp_card_pdf', acceptedOnly: true });
  await bulk.getByRole('button', { name: 'Schließen', exact: true }).click();
  await single.getByRole('button', { name: 'Drucken', exact: true }).click();
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect(
    bulk.getByRole('button', { name: 'Haftverzicht herunterladen' }),
  ).toBeVisible();
  expect(requests[2]).toEqual({ kind: 'waiver_pdf', entryId });
  await bulk.getByRole('button', { name: 'Schließen', exact: true }).click();
  // Configuration moved out of the list menu into the settings editor.
  await expect(
    bulkTrigger.getByRole('button', {
      name: 'Druckeinstellungen',
      exact: true,
    }),
  ).toHaveCount(0);
  const dialog = page.getByRole('region', {
    name: 'Druckeinstellungen',
    exact: true,
  });
  await dialog
    .getByRole('textbox', { name: 'Haftverzichtstext' })
    .fill('Eigener Text des Vereins.');
  await dialog.getByRole('checkbox', { name: 'Transponder' }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Orga-Code' }).uncheck();
  await dialog
    .getByRole('button', { name: 'Druckeinstellungen speichern', exact: true })
    .click();
  await expect(dialog).toContainText('Druckeinstellungen gespeichert.');
  expect(settings.waiverText).toBe('Eigener Text des Vereins.');
  expect(settings.stations).not.toContain('transponder');
  expect(settings.fields).not.toContain('orgaCode');
  const waiver = page
    .locator('.admin-detail-view .nb-document-list li')
    .filter({ hasText: 'Haftverzicht Fahrer' });
  await waiver
    .getByRole('button', { name: 'Als unterschrieben markieren' })
    .click();
  await expect(waiver).toContainText('Unterschrieben');
  const undo = waiver.getByRole('button', {
    name: 'Unterschrift zurücknehmen',
  });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(waiver).toContainText('Ausstehend');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Haftverzicht', exact: true })
    .selectOption('false');
  await bulkTrigger
    .getByRole('button', { name: 'Drucken', exact: true })
    .click();
  await bulk
    .getByRole('combobox', { name: 'Druckumfang' })
    .selectOption('filtered');
  await expect(
    bulk.getByRole('button', { name: 'Stempelkarten herunterladen' }),
  ).toHaveCount(0);
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect.poll(() => requests.length).toBe(4);
  expect(requests[3]?.filters).toEqual({
    search: 'Thomas Berger',
    waiverReceived: false,
  });
  await bulk
    .getByRole('combobox', { name: 'Druckumfang' })
    .selectOption('selection');
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect.poll(() => requests.length).toBe(5);
  expect(requests[4]).toEqual({ kind: 'stamp_card_pdf', entryIds: [entryId] });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(bulk).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (process.env.NENNBOX_DESIGN_EVIDENCE)
      await page.screenshot({
        path: `${process.env.NENNBOX_DESIGN_EVIDENCE}/print-office-${width}.png`,
      });
  }
});

test('read-only users see receipt status without print or editing actions', async ({
  page,
}) => {
  await page.goto(`${fixture}?readOnly`);
  const waiver = page
    .locator('.nb-document-list li')
    .filter({ hasText: 'Haftverzicht Fahrer' });
  await expect(waiver).toContainText('Ausstehend');
  await expect(waiver.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Erzeugen' })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Druckeinstellungen' }),
  ).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

test('uncertain queue retries reuse the key and polling failures stay recoverable', async ({
  page,
}) => {
  const keys: string[] = [];
  let polls = 0;
  await page.route('**/admin/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/print-documents')) {
      keys.push(request.headers()['idempotency-key']!);
      if (keys.length === 1) return route.fulfill({ status: 503 });
      return route.fulfill({ status: 202, json: { jobId, status: 'running' } });
    }
    if (path.endsWith('/status')) {
      polls += 1;
      if (polls === 1) return route.fulfill({ status: 503 });
      return route.fulfill({ json: { status: 'finished' } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(fixture);
  const bulkTrigger = page
    .getByRole('region', { name: 'Ausdrucke', exact: true })
    .first();
  await bulkTrigger
    .getByRole('button', { name: 'Drucken', exact: true })
    .click();
  const bulk = page.getByRole('dialog', { name: 'Drucken', exact: true });
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect(bulk.getByRole('alert')).toContainText(
    'PDF konnte nicht gestartet werden',
  );
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  expect(keys[1]).toBe(keys[0]);
  await expect(
    bulk.getByRole('button', { name: 'Status erneut prüfen' }),
  ).toBeVisible();
  await bulk.getByRole('button', { name: 'Status erneut prüfen' }).click();
  await expect(
    bulk.getByRole('button', { name: 'Haftverzicht herunterladen' }),
  ).toBeVisible();
});
