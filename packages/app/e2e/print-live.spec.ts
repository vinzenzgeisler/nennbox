import { chooseEvent } from './support/phone.js';
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

test('office prints real waiver, stamp card and confirmation artifacts', async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/app');
  const { signInAsAdmin } = await import('./support/admin-session.js');
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible({ timeout: 30000 });
  await chooseEvent(page, 'Historischer Bergpreis 2027');
  const evidence = process.env.PRINT_EVIDENCE_DIR ?? '/tmp/print-live-evidence';
  mkdirSync(evidence, { recursive: true });
  // The download must match the applied (debounced) scope, not the old list.
  const filtered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === '/admin/entries' &&
      url.searchParams.get('search') === 'Thomas Berger' &&
      response.ok()
    );
  });
  await page.getByRole('searchbox', { name: 'Suche' }).fill('Thomas Berger');
  await filtered;
  const row = page
    .getByRole('row')
    .filter({ hasText: 'Thomas Berger' })
    .first();
  await expect(row).toBeVisible();
  await page
    .getByRole('region', { name: 'Ausdrucke', exact: true })
    .first()
    .getByRole('button', { name: 'Drucken', exact: true })
    .click();
  const bulk = page.getByRole('dialog', { name: 'Drucken', exact: true });
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect(
    bulk.getByRole('button', { name: 'Haftverzicht herunterladen' }),
  ).toBeVisible({ timeout: 90000 });
  let pending = page.waitForEvent('download');
  await bulk
    .getByRole('button', { name: 'Haftverzicht herunterladen' })
    .click();
  let download = await pending;
  await download.saveAs(evidence + '/live-waiver.pdf');
  expect(
    execFileSync('pdftotext', [evidence + '/live-waiver.pdf', '-'], {
      encoding: 'utf8',
    }),
  ).toContain('Thomas Berger');
  await bulk
    .getByRole('combobox', { name: 'Dokument', exact: true })
    .selectOption('stamp_card_pdf');
  await bulk
    .getByRole('button', { name: /^(Erzeugen|Erneut erzeugen)$/ })
    .click();
  await expect(
    bulk.getByRole('button', { name: 'Stempelkarten herunterladen' }),
  ).toBeVisible({ timeout: 90000 });
  pending = page.waitForEvent('download');
  await bulk
    .getByRole('button', { name: 'Stempelkarten herunterladen' })
    .click();
  download = await pending;
  await download.saveAs(evidence + '/live-stamp-card.pdf');
  expect(
    execFileSync('pdftotext', [evidence + '/live-stamp-card.pdf', '-'], {
      encoding: 'utf8',
    }),
  ).toContain('THOMAS BERGER');
  await page.screenshot({
    path: evidence + '/office-1440.png',
    fullPage: true,
  });
  await bulk.getByRole('button', { name: 'Schließen', exact: true }).click();
  await row.locator('[data-entry-action]').click();
  const preview = page.getByRole('complementary', { name: 'Nennungsvorschau' });
  await preview.getByRole('button', { name: 'Nennung öffnen' }).click();
  const detail = page.getByRole('region', {
    name: 'Nennung im Detail',
    exact: true,
  });
  await expect(detail).toBeVisible();
  await detail.getByRole('tab', { name: /Unterlagen/ }).click();
  const waiver = detail
    .locator('.nb-document-list li')
    .filter({ hasText: 'Haftverzicht Fahrer' });
  const mark = waiver.getByRole('button', {
    name: 'Als unterschrieben markieren',
  });
  await expect(mark).toBeVisible();
  await mark.click();
  await expect(waiver).toContainText('Unterschrieben');
  await page.screenshot({
    path: evidence + '/detail-1440.png',
    fullPage: true,
  });
});
