import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { eventWithEntries } from './support/entry-list-fixture.js';

// Own event with six entries: the shared demo event is changed by parallel specs.
const ENTRIES = 6;

async function openList(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await signInAsAdmin(page);
  const eventId = await eventWithEntries(page, 'select-all', ENTRIES);
  await page.goto(`/app?eventId=${eventId}`);
  await expect(page.locator('.nb-entry-list-row').first()).toBeVisible({
    timeout: 15_000,
  });
}

test('select all from the table head, the selection bar and Ctrl+A', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openList(page);
  const rows = page.locator('.nb-entry-list-row');
  await expect(rows).toHaveCount(ENTRIES);
  const count = ENTRIES;
  const head = page.locator('thead input[type=checkbox]');
  const checked = page.locator('tbody input[type=checkbox]:checked');
  await expect(head).not.toBeChecked();
  expect(
    await head.evaluate((box: HTMLInputElement) => box.indeterminate),
  ).toBe(false);

  // One row selected: the head shows "some", the bar offers to select the rest.
  await rows.first().locator('input[type=checkbox]').check({ force: true });
  await expect
    .poll(() => head.evaluate((box: HTMLInputElement) => box.indeterminate))
    .toBe(true);
  const bar = page.getByRole('region', { name: 'Massenaktionen' });
  await expect(bar).toContainText(/1 von \d+ ausgewählt/);
  await bar
    .getByRole('button', {
      name: new RegExp(`^Alle ${count} (geladenen )?auswählen$`),
    })
    .click();
  await expect(checked).toHaveCount(count);
  await expect(head).toBeChecked();
  await expect(bar).toContainText(new RegExp(`^${count} von \\d+ ausgewählt`));
  await expect(bar.getByRole('button', { name: /auswählen$/ })).toHaveCount(0);

  // The head toggles back to empty, and the bar goes away.
  await head.uncheck({ force: true });
  await expect(checked).toHaveCount(0);
  await expect(bar).toHaveCount(0);

  const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
  await rows.nth(1).locator('input[type=checkbox]').check({ force: true });
  if (evidence) {
    mkdirSync(evidence, { recursive: true });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${evidence}/select-some-1440.png` });
  }

  // Ctrl+A in the search field keeps selecting its text; with focus in the list it selects all rows.
  await page
    .getByRole('searchbox')
    .or(page.getByPlaceholder('In Nennungen suchen'))
    .first()
    .focus();
  await page.keyboard.press('Control+A');
  await expect(checked).toHaveCount(1);
  await rows.nth(2).locator('.nb-entry-list-open').focus();
  await page.keyboard.press('Control+A');
  await expect(checked).toHaveCount(count);
  if (evidence) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${evidence}/select-all-1440.png` });
  }
});
