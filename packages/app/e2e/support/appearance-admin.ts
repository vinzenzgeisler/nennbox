import { expect, type Browser, type Page } from '@playwright/test';
import {
  adminApiHeaders,
  signInAsAdmin,
  signInThroughUi,
} from './admin-session.js';
/** A unique administrator and one real email-code session, never shared with other specs. */
export async function appearanceAdmin(browser: Browser, bootstrap: Page) {
  await signInAsAdmin(bootstrap);
  const email = 'appearance-admin-' + Date.now() + '@example.test';
  const headers = await adminApiHeaders(bootstrap.context());
  const response = await bootstrap.request.post('/admin/team/invitations', {
    headers,
    data: { email, role: 'admin' },
  });
  expect(response.ok()).toBe(true);
  const mail = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
  let link = '';
  await expect
    .poll(
      async () => {
        const list = (await (
          await fetch(
            mail + '/api/v1/search?query=' + encodeURIComponent('to:' + email),
          )
        ).json()) as { messages?: { ID: string }[] };
        for (const item of list.messages ?? []) {
          const body = (await (
            await fetch(mail + '/api/v1/message/' + item.ID)
          ).json()) as { Text?: string };
          link =
            body.Text?.match(
              /https?:\/\/[^\s"<>]*\/invitation#token=[A-Za-z0-9_-]{43}/,
            )?.[0] ?? '';
          if (link) return true;
        }
        return false;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  const context = await browser.newContext({
    locale: 'de-DE',
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const target = new URL(link);
  await page.goto(target.pathname + target.hash);
  await expect(
    page.getByRole('heading', { name: 'Du bist eingeladen' }),
  ).toBeVisible();
  await signInThroughUi(page, email, '/invitation');
  await page
    .getByRole('button', { name: 'Einladung annehmen', exact: true })
    .click();
  await page.getByRole('button', { name: 'Zur Verwaltung' }).click();
  await expect(
    page.getByRole('heading', { name: 'Nennungen', level: 1 }),
  ).toBeVisible({ timeout: 60_000 });
  return { context, page, state: await context.storageState() };
}
