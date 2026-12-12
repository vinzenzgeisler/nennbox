import { expect, test } from '@playwright/test';
import { adminEmail } from './support/admin-session.js';
import {
  startPreviewApi,
  stopPreviewApi,
  routePreviewApi,
} from './support/preview-api.js';
import { registerAndMailLink } from './support/participant-mail-link.js';

let preview: Awaited<ReturnType<typeof startPreviewApi>>;
test.beforeAll(async () => {
  preview = await startPreviewApi();
});
test.afterAll(async () => {
  if (preview) await stopPreviewApi(preview.process);
});

test('preview: mailed code can be adopted in one tap and signs in', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await routePreviewApi(page, preview.origin);
  await page.goto('/app');
  await expect(page.getByText('VORSCHAU', { exact: true })).toBeVisible();
  await page.getByLabel('E-Mail-Adresse').fill(adminEmail());
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText(/Vorschau: Code \d{6}/)).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByLabel('Sechsstelliger Code')).toHaveValue('');
  await page.screenshot({ path: '/tmp/nennbox-327-code-mobile.png' });
  await page.getByRole('button', { name: 'übernehmen', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 60_000 });
});

test('preview: requesting a participant link displays a working local link', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const { link, address, name } = await registerAndMailLink(
    page,
    request,
    false,
  );
  const context = await browser.newContext();
  try {
    const portal = await context.newPage();
    await routePreviewApi(portal, preview.origin);
    await portal.goto(new URL(link).pathname);
    await portal.getByLabel('E-Mail-Adresse').fill(address);
    await portal
      .getByRole('button', { name: 'Link per E-Mail erhalten', exact: true })
      .click();
    const open = portal.getByRole('link', { name: 'Vorschau: Link öffnen' });
    await expect(open).toBeVisible({ timeout: 60_000 });
    expect(await open.getAttribute('href')).toMatch(
      /^\/events\/[^/]+\/my-entry#token=/,
    );
    await open.click();
    await expect(
      portal.getByRole('heading', { name, exact: true }),
    ).toBeVisible({ timeout: 60_000 });
  } finally {
    await context.close();
  }
});
