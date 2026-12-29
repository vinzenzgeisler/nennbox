import { expect, test } from '@playwright/test';
import { signInAsAdmin, signInThroughUi } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

for (const width of [1440, 390]) {
  test('deep links, history and sharing at ' + width, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      locale: 'de-DE',
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (value: string) => {
            sessionStorage.setItem('test-shared-link', value);
          },
        },
        configurable: true,
      });
    });
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    const row = page
      .locator(width === 390 ? '.nb-mrow' : '.nb-entry-list-row')
      .first();
    await expect(row).toBeVisible();
    const listUrl = page.url();
    if (width === 390) await row.locator('[data-entry-action]').click();
    else await row.locator('[data-entry-action]').dblclick();
    const detail = page.locator('.nb-entry-page');
    await expect(detail).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp('/app/events/[^/]+/entries/[^/?]+$'),
    );
    const link = page.url();
    await page
      .getByRole('button', { name: 'Link teilen', exact: true })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Link kopiert' }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => sessionStorage.getItem('test-shared-link')),
    ).toBe(link);
    await page.screenshot({
      path: 'test-results/routing-share-' + width + '.jpg',
      type: 'jpeg',
      quality: 80,
    });
    await detail.getByRole('tab', { name: /Unterlagen/ }).click();
    await expect(page).toHaveURL(/tab=documents/);
    await page.reload();
    await expect(
      detail.getByRole('tab', { name: /Unterlagen/ }),
    ).toHaveAttribute('aria-selected', 'true');
    await page.goto(link);
    await expect(detail).toBeVisible();
    await page.goto(listUrl);
    await expect(row).toBeVisible();
    await page.goBack();
    await expect(detail).toBeVisible();
    await page.goForward();
    await expect(row).toBeVisible();
    await page.goto(link);
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'share', {
        value: async (data: ShareData) =>
          sessionStorage.setItem('test-native-share', data.url ?? ''),
        configurable: true,
      }),
    );
    await page
      .getByRole('button', { name: 'Link teilen', exact: true })
      .click();
    expect(
      await page.evaluate(() => sessionStorage.getItem('test-native-share')),
    ).toBe(link);
    if (width === 390)
      await page
        .getByRole('button', { name: 'Zurück zu den Nennungen', exact: true })
        .click();
    else
      await page
        .getByRole('button', { name: 'Nennungen', exact: true })
        .click();
    await expect(detail).not.toBeVisible();
    await expect(row).toBeVisible();
    if (width === 1440) {
      await page.goto(link);
      const crumbs = page.getByRole('navigation', {
        name: 'Brotkrümel',
        exact: true,
      });
      await expect(crumbs.locator('ol > li')).toHaveCount(3);
      await expect(crumbs.locator('[aria-current="page"]')).toHaveText(
        'Nennung',
      );
      await crumbs
        .getByRole('link', { name: 'Nennungen', exact: true })
        .click();
      await expect(row).toBeVisible();
      const settings =
        new URL(link).pathname.split('/entries')[0] + '/settings/memory';
      await page.goto(settings);
      await expect(crumbs.locator('[aria-current="page"]')).toHaveText(
        'Teilnehmer-Gedächtnis',
      );
      await page.screenshot({
        path: 'test-results/routing-breadcrumbs.jpg',
        type: 'jpeg',
        quality: 80,
      });
      await crumbs
        .getByRole('link', { name: 'Einstellungen', exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp('/settings$'));
      await expect(crumbs.locator('[aria-current="page"]')).toHaveText(
        'Einstellungen',
      );
    }
    await context.close();
  });
}

test('signed-out deep link returns after login and missing IDs are quiet', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ locale: 'de-DE' });
  const page = await context.newPage();
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible();
  await chooseEvent(page, 'Historischer Bergpreis 2027');
  await page
    .locator('.nb-entry-list-row')
    .first()
    .locator('[data-entry-action]')
    .dblclick();
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  const link = new URL(page.url()).pathname;
  await context.clearCookies();
  // Global setup uses this account too. Honor the real server's 60s resend budget,
  // rather than bypassing rate limits or repeatedly requesting a code.
  await page.waitForTimeout(61_000);
  await signInThroughUi(page, undefined, link);
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(link);
  await page.goto(
    link.replace(/[^/]+$/, '00000000-0000-4000-8000-000000000000'),
  );
  await expect(
    page.getByRole('heading', { name: 'Seite nicht gefunden' }),
  ).toBeVisible();
  await context.close();
});
