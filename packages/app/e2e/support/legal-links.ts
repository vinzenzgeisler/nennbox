import { expect, type Page } from '@playwright/test';

/** Shared live registration/portal smoke checks at the supported design widths. */
export async function assertLegalLinks(page: Page, selector: string) {
  const original = page.viewportSize();
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const nav = page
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
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  if (original) await page.setViewportSize(original);
}
