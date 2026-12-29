import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const shots = process.env.STATES_SCREENSHOTS;
test('public form loading, unavailable and network retry use the form frame without leaking event data', async ({
  page,
}) => {
  test.setTimeout(60_000);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/registration/form', async (route) => {
      await wait;
      await route.fulfill({ status: 404, json: {} });
    });
    await page.goto('/events/not-a-real-event-398/register');
    await expect(page.locator('.nb-skeleton-form')).toBeVisible();
    await expect(page.locator('.nb-reg.is-surface')).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.locator('.nb-reg-sidebar')).toHaveCount(0);
    release();
    await expect(
      page.getByRole('heading', { name: 'Formular nicht verfügbar' }),
    ).toBeVisible();
    await expect(page.locator('body')).not.toContainText(
      'not-a-real-event-398',
    );
    if (shots) {
      mkdirSync(shots, { recursive: true });
      await page.screenshot({
        path: shots + '/form-unavailable-' + width + '.png',
      });
    }
    await page.unroute('**/registration/form');
    await page.route('**/registration/form', (route) => route.abort('failed'));
    await page.getByRole('button', { name: 'Erneut versuchen' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Deine Nennung wurde nicht abgesendet',
    );
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true);
    await page.unroute('**/registration/form');
  }
});
test('404, bootstrap failure and offline fallback offer safe next actions', async ({
  page,
}) => {
  await page.goto('/no-such-page-398');
  await expect(
    page.getByRole('heading', { name: 'Seite nicht gefunden' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Zur Übersicht' }),
  ).toHaveAttribute('href', '/');
  await page.route('**/runtime/bootstrap', (route) =>
    route.fulfill({ status: 503, body: 'private error detail' }),
  );
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Das hat nicht geklappt' }),
  ).toBeVisible();
  await expect(page.locator('body')).not.toContainText('private error detail');
  await page.unroute('**/runtime/bootstrap');
  await page.goto('/offline.html');
  await expect(
    page.getByRole('heading', { name: 'Keine Verbindung' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Verbindung erneut prüfen' }),
  ).toHaveAttribute('href', '');
  await expect
    .poll(() =>
      page
        .getByRole('link')
        .evaluate((node) => getComputedStyle(node).backgroundColor),
    )
    .toBe('rgb(25, 59, 48)');
});
