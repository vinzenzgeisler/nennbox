import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { openAccountEntry } from './support/phone.js';

// Edits the shared club address and restores it; nothing else reads that value, so it runs with the shared-data specs.
for (const width of [1440, 1024, 390]) {
  test(`club address is editable in settings at ${width}px`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const openClub = async () => {
      // On phones the settings entry sits in the account sheet behind the profile button.
      await openAccountEntry(page, 'Einstellungen', width);
      await page
        .getByRole(width === 390 ? 'button' : 'link', {
          name: 'Vereinsdaten',
          exact: true,
        })
        .click();
      await expect(
        page.getByRole('region', { name: 'Vereinsdaten' }),
      ).toBeVisible();
    };
    const address = page.getByRole('textbox', { name: 'Anschrift' });
    let original = '';
    try {
      await signInAsAdmin(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen' }),
      ).toBeVisible({ timeout: 60_000 });
      await openClub();
      await expect(address).toBeVisible();
      original = await address.inputValue();

      const next = `Rennstraße ${width}\n12345 Teststadt`;
      await address.fill(next);
      await page
        .getByRole('button', { name: 'Speichern', exact: true })
        .click();
      await expect(page.getByText('Vereinsdaten gespeichert.')).toBeVisible();
      const shots = process.env.CLUB_SETTINGS_SHOTS;
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await page.screenshot({
          path: `${shots}/club-settings-${width}.png`,
          fullPage: true,
        });
      }
      // No horizontal overflow at any width.
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);

      await page.goto('/app');
      await openClub();
      await expect(address).toHaveValue(next);
    } finally {
      if (original !== undefined && page.url()) {
        await page.goto('/app');
        await openClub().catch(() => undefined);
        await address.fill(original).catch(() => undefined);
        await page
          .getByRole('button', { name: 'Speichern', exact: true })
          .click()
          .catch(() => undefined);
      }
      await context.close();
    }
    expect(errors).toEqual([]);
  });
}
