import { expect, type Page } from '@playwright/test';
import { signInAsAdmin } from './admin-session.js';
import { chooseEvent, openTab } from './phone.js';

export async function openPayments(
  page: Page,
  width: number,
  eventId?: string,
) {
  await signInAsAdmin(page, eventId ? `/app?eventId=${eventId}` : '/app');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible({ timeout: 60_000 });
  if (!eventId) await chooseEvent(page, 'Historischer Bergpreis 2027');
  if (width === 390) await openTab(page, 'Zahlungen');
  else
    await page
      .getByRole('button', { name: 'Zahlungen', exact: true })
      .or(page.getByRole('link', { name: 'Zahlungen', exact: true }))
      .first()
      .click();
  await expect(
    width === 390
      ? page.getByRole('heading', { level: 1, name: 'Zahlungen', exact: true })
      : page.getByRole('tablist', { name: 'Bereiche der Zahlungen' }),
  ).toBeVisible();
}

/** Desktop keeps tabs; phone opens subpages from overview groups. */
export async function openPaymentsSection(
  page: Page,
  width: number,
  name: string,
) {
  if (width !== 390) return page.getByRole('tab', { name }).click();
  const back = page.getByRole('button', {
    name: 'Zurück zum Zahlungsüberblick',
  });
  if (await back.isVisible()) await back.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Zahlungen', exact: true }),
  ).toBeVisible();
  if (name === 'Überblick') return;
  await page
    .locator('.nb-mrow-main')
    .filter({ hasText: new RegExp(`^${name}`) })
    .last()
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name, exact: true }),
  ).toBeVisible();
}
