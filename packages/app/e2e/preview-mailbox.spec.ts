import { expectParticipantReady } from './support/portal-navigation.js';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { adminEmail } from './support/admin-session.js';
import {
  startPreviewApi,
  stopPreviewApi,
  routePreviewApi,
} from './support/preview-api.js';
import { registerAndMailLink } from './support/participant-mail-link.js';

/** Respect the real one-minute mail dedupe window; never reuse an older mail. */
async function waitForFreshMailWindow(
  request: APIRequestContext,
  email: string,
) {
  const origin = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
  const response = await request.get(
    origin + '/api/v1/search?query=' + encodeURIComponent('to:' + email),
  );
  expect(response.ok()).toBe(true);
  const list = (await response.json()) as { messages: { Created: string }[] };
  const newest = Math.max(
    0,
    ...list.messages.map((mail) => Date.parse(mail.Created)),
  );
  const delay = newest + 61_000 - Date.now();
  if (delay > 0) await new Promise((done) => setTimeout(done, delay));
}

let preview: Awaited<ReturnType<typeof startPreviewApi>>;
test.beforeAll(async () => {
  preview = await startPreviewApi();
});
test.afterAll(async () => {
  if (preview) await stopPreviewApi(preview.process);
});

test('preview: mailed code can be adopted in one tap and signs in', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  await waitForFreshMailWindow(request, adminEmail());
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
    await waitForFreshMailWindow(request, address);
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
    await expectParticipantReady(portal, name);
  } finally {
    await context.close();
  }
});
