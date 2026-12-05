import { mkdirSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

/** Shared live registration/portal smoke checks at the supported design widths. */
export async function assertLegalLinks(page: Page, selector: string) {
  for (const width of [1440, 1024, 390]) {
    const context = await page
      .context()
      .browser()!
      .newContext({
        storageState: await page.context().storageState(),
        viewport: { width, height: 900 },
        isMobile: width === 390,
        hasTouch: width === 390,
        locale: 'de-DE',
      });
    try {
      const screen = await context.newPage();
      await screen.goto(page.url());
      const nav = screen
        .locator(selector)
        .getByRole('navigation', { name: 'Rechtliche Informationen' });
      await expect(
        nav.getByRole('link', { name: 'Datenschutz', exact: true }),
      ).toHaveAttribute('href', '/legal/privacy');
      await expect(
        nav.getByRole('link', { name: 'Teilnahmebedingungen', exact: true }),
      ).toHaveAttribute('href', '/legal/terms');
      const imprint = nav.getByRole('link', { name: 'Impressum', exact: true });
      await imprint.scrollIntoViewIfNeeded();
      await expect(imprint).toBeVisible();
      expect(
        await screen.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      if (process.env.LEGAL_SCREENSHOT_DIR) {
        mkdirSync(process.env.LEGAL_SCREENSHOT_DIR, { recursive: true });
        await screen.screenshot({
          path:
            process.env.LEGAL_SCREENSHOT_DIR +
            '/' +
            (selector.includes('footer') ? 'registration' : 'portal') +
            '-' +
            width +
            '.png',
          fullPage: true,
        });
      }
    } finally {
      await context.close();
    }
  }
}
