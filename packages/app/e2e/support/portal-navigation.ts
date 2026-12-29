import { expect, type Page } from '@playwright/test';

/** The overview greeting replaces the old event-name h1, not the event identity. */
export async function expectParticipantReady(page: Page, eventName: string) {
  await expect(
    page.getByRole('heading', { level: 1, name: /^Hallo / }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(
    page
      .locator('.nb-participant-eyebrow')
      .filter({ hasText: eventName })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
}

/** Exercise the public deep links; no session redemption or API bypass. */
export async function openParticipantSection(
  page: Page,
  section:
    | 'overview'
    | 'entry'
    | 'settings'
    | 'documents'
    | 'payment'
    | 'messages'
    | 'requests',
) {
  await page.goto(page.url().split('#')[0] + '#portal-' + section);
  await expect(
    page.locator('.nb-participant-main h1').filter({ visible: true }),
  ).toBeVisible();
}
