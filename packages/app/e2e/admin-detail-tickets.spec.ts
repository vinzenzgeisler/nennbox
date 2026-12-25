import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

for (const width of [1440, 390]) {
  test(`admin detail evidence at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 1000 });
    await page.clock.setFixedTime(new Date('2026-12-22T12:30:00Z'));
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { name: 'Nennungen', exact: true }),
    ).toBeVisible();
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    const row = page
      .locator(width === 390 ? '.nb-mrow' : '.nb-entry-list-row')
      .first();
    await expect(row).toBeVisible();
    const action = row.locator('[data-entry-action]');
    if (width === 390) await action.click();
    else await action.dblclick();
    await expect(page.locator('.nb-entry-page')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Fahrer', exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(1500);
    if (width === 1440) {
      await expect(
        page.getByRole('button', { name: /Mögliche Doppelnennung · Nr. 69/ }),
      ).toHaveCount(1);
      await expect(page.locator('[aria-label="Warnungen"]')).toHaveCount(0);
    }
    if (process.env.ADMIN2_EVIDENCE)
      await page.screenshot({
        path: `${process.env.ADMIN2_EVIDENCE}/nennung-${process.env.ADMIN2_PHASE ?? 'after'}-${width}.png`,
        fullPage: true,
      });
  });
}
