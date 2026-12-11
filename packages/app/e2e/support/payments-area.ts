import { expect, type Page } from '@playwright/test';
import { signInAsAdmin } from './admin-session.js';

export async function openPayments(page: Page, width: number) {
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible({ timeout: 60_000 });
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  const nav = page.getByRole('link', { name: 'Zahlungen', exact: true });
  if (width === 390 && !(await nav.first().isVisible()))
    await page.getByText('Mehr', { exact: true }).click();
  await page
    .getByRole('button', { name: 'Zahlungen', exact: true })
    .or(nav)
    .first()
    .click();
  await expect(
    width === 390
      ? page.getByRole('button', { name: /^Bereich: / })
      : page.getByRole('tablist', { name: 'Bereiche der Zahlungen' }),
  ).toBeVisible();
}

/** Desktop: the tab; phone (390 px): the area chip and its chooser sheet. */
export async function openPaymentsSection(
  page: Page,
  width: number,
  name: string,
) {
  if (width !== 390) return page.getByRole('tab', { name }).click();
  await page.getByRole('button', { name: /^Bereich: / }).click();
  await page
    .getByRole('dialog', { name: 'Bereich der Zahlungen' })
    .getByRole('radio', { name })
    .click();
  await expect(
    page.getByRole('button', { name: `Bereich: ${name}` }),
  ).toBeVisible();
}
