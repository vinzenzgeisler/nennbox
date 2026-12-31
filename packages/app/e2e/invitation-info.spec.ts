import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { adminApiHeaders, newAdminContext } from './support/admin-session.js';

test('real invitation mail and anonymous acceptance explain club, role and inviter', async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const admin = await newAdminContext(browser);
  const origin = process.env.NENNBOX_APP_URL!;
  const mailpit = process.env.NENNBOX_MAILPIT_URL!;
  const email = 'lane444-info-' + Date.now() + '@example.test';
  const headers = await adminApiHeaders(admin);
  const organizationResponse = await admin.request.get(
    origin + '/admin/organization',
  );
  expect(organizationResponse.ok()).toBe(true);
  const organizationBody = await organizationResponse.json();
  const organizationName =
    organizationBody.name ?? organizationBody.organization?.name;
  expect(organizationName).toBeTruthy();
  const response = await admin.request.post(
    origin + '/admin/team/invitations',
    { headers, data: { email, role: 'office' } },
  );
  expect(response.status()).toBe(201);
  let message: { Subject: string; Text: string; HTML: string } | undefined;
  let messageId = '';
  await expect
    .poll(
      async () => {
        const list = await (
          await request.get(
            mailpit +
              '/api/v1/search?query=' +
              encodeURIComponent('to:' + email),
          )
        ).json();
        const item = list.messages?.[0];
        if (!item) return false;
        messageId = item.ID;
        message = await (
          await request.get(mailpit + '/api/v1/message/' + item.ID)
        ).json();
        return Boolean(message?.Text?.includes('/invitation#token='));
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  expect(message!.Subject).toContain(
    'lädt dich zu ' + organizationName + ' bei NENNBOX ein',
  );
  expect(message!.Text).toContain('Nennbüro');
  expect(message!.Text).toContain('Gültig bis:');
  expect(message!.HTML).toContain('Einladung annehmen');
  const link = message!.Text.split(/\s+/).find((word) =>
    word.includes('/invitation#token='),
  );
  expect(link).toBeTruthy();
  const effects: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === '/auth/invitations/redeem')
      effects.push('redeem');
  });
  await page.goto(link!);
  await expect(
    page.getByRole('heading', { name: organizationName, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(new RegExp('hat dich zu .* als Nennbüro eingeladen')),
  ).toBeVisible();
  await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  expect(effects).toEqual([]);
  for (const width of [1200, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (process.env.INVITATION_EVIDENCE) {
      mkdirSync(process.env.INVITATION_EVIDENCE, { recursive: true });
      await page.screenshot({
        path: process.env.INVITATION_EVIDENCE + '/acceptance-' + width + '.jpg',
        type: 'jpeg',
        quality: 80,
        fullPage: true,
      });
    }
  }
  if (process.env.INVITATION_EVIDENCE) {
    const mailPage = await admin.newPage();
    await mailPage.setViewportSize({ width: 1200, height: 900 });
    await mailPage.goto(mailpit + '/view/' + messageId);
    await expect(
      mailPage.getByText(message!.Subject, { exact: false }).first(),
    ).toBeVisible();
    await mailPage.screenshot({
      path: process.env.INVITATION_EVIDENCE + '/mailpit.jpg',
      type: 'jpeg',
      quality: 80,
    });
  }
  const { id } = await response.json();
  expect(
    (
      await admin.request.post(
        origin + '/admin/team/invitations/' + id + '/revoke',
        { headers },
      )
    ).status(),
  ).toBe(204);
  await page.goto(link!);
  await expect(
    page.getByRole('heading', { name: 'Einladung nicht verfügbar' }),
  ).toBeVisible();
  await expect(page.getByLabel('E-Mail-Adresse')).toHaveCount(0);
  expect(effects).toEqual([]);
  await admin.close();
});
