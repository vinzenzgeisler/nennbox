import { openProfileEntry, openSettingsCard } from './support/settings.js';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { signInAsAdmin, signInThroughUi } from './support/admin-session.js';

async function teamSettings(page: Page) {
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Team & Rollen');
  await expect(
    page.getByRole('heading', { name: 'Team', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Person einladen' }),
  ).toBeVisible();
}
async function invitationLink(request: APIRequestContext, email: string) {
  const base =
    process.env.NENNBOX_MAILPIT_URL ??
    process.env.COMMUNITY_MAILPIT_BASE_URL ??
    'http://localhost:8025';
  let link = '';
  await expect
    .poll(
      async () => {
        const response = await request.get(`${base}/api/v1/messages`);
        const list = (await response.json()) as { messages?: { ID: string }[] };
        for (const item of list.messages ?? []) {
          if (!JSON.stringify(item).includes(email)) continue;
          const message = await request.get(
            `${base}/api/v1/message/${item.ID}`,
          );
          const body = (await message.json()) as {
            Text?: string;
            HTML?: string;
          };
          link =
            `${body.Text ?? ''}\n${body.HTML ?? ''}`.match(
              /https?:\/\/[^\s"<>]*\/invitation#token=[A-Za-z0-9_-]{43}/,
            )?.[0] ?? '';
          if (link) return true;
        }
        return false;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  // Keep the fixture's token while targeting this test's app, not an old preview host.
  const url = new URL(link);
  return `${url.pathname}${url.hash}`;
}

test('team invitation requires explicit acceptance; role changes and deactivation revoke access', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(180_000);
  const email = `team-e2e-${Date.now()}@example.test`;
  const invitee = await browser.newContext({ locale: 'de-DE' });
  const invited = await invitee.newPage();
  try {
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible({ timeout: 60_000 });
    await teamSettings(page);
    await page.getByRole('button', { name: 'Person einladen' }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'E-Mail-Adresse' }).fill(email);
    await expect(
      dialog.getByRole('radio', { name: /Nur lesen/ }),
    ).toBeChecked();
    await dialog
      .getByRole('button', { name: 'Einladung senden', exact: true })
      .click();
    await expect(
      page.getByText('Einladung wurde gesendet.', { exact: true }),
    ).toBeVisible();
    const link = await invitationLink(request, email);
    const effects: string[] = [];
    invited.on('request', (req) => {
      if (
        req.method() === 'POST' &&
        /\/auth\/(session|invitations\/redeem)$/.test(
          new URL(req.url()).pathname,
        )
      )
        effects.push(new URL(req.url()).pathname);
    });
    await invited.goto(new URL(link, page.url()).href);
    await expect(
      invited.getByRole('heading', { name: 'Du bist eingeladen' }),
    ).toBeVisible();
    expect(new URL(invited.url()).hash).toBe('');
    expect(effects).toEqual([]);
    // No account exists yet: the first valid code creates it, no operator step.
    await signInThroughUi(invited, email, '/invitation');
    await expect(
      invited.getByRole('button', { name: 'Einladung annehmen', exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    expect(effects).toEqual([]);
    await invited
      .getByRole('button', { name: 'Einladung annehmen', exact: true })
      .click();
    await expect(
      invited.getByRole('heading', { name: 'Du bist jetzt Teil des Teams.' }),
    ).toBeVisible();
    expect(effects).toEqual(['/auth/invitations/redeem', '/auth/session']);
    await invited.getByRole('button', { name: 'Zur Verwaltung' }).click();
    await expect(
      invited.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible();
    await page.reload();
    await teamSettings(page);
    const member = page.getByRole('listitem').filter({ hasText: email });
    await expect(member).toContainText('Nur lesen');
    await member.locator('summary[aria-haspopup="menu"]').click();
    await member.getByRole('menuitem', { name: 'Rolle ändern' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: /Nennbüro/ }).check();
    await dialog.getByRole('button', { name: 'Rolle speichern' }).click();
    await expect(member).toContainText('Nennbüro');
    // A role change revokes the old session too. Reauthenticate before testing
    // deactivation, so that each privilege boundary invalidates a live session.
    expect(
      (
        await invitee.request.get(new URL('/auth/identity', invited.url()).href)
      ).status(),
    ).toBe(401);
    expect(
      (
        await invitee.request.get(new URL('/admin/team', invited.url()).href)
      ).status(),
    ).toBe(401);
    // Account-wide email-code admission intentionally has a one-minute cooldown.
    await new Promise((resolve) => setTimeout(resolve, 61_000));
    await signInThroughUi(invited, email);
    await expect(
      invited.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible();
    await member.locator('summary[aria-haspopup="menu"]').click();
    await member.getByRole('menuitem', { name: 'Deaktivieren' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Deaktivieren', exact: true })
      .click();
    await expect(member).toContainText('Deaktiviert');
    // Assert the disabled user's existing token loses API access immediately.
    const response = invited.waitForResponse(
      (res) =>
        new URL(res.url()).pathname.startsWith('/admin/') &&
        [401, 403].includes(res.status()),
    );
    await invited.reload();
    await expect(invited.getByLabel('E-Mail-Adresse')).toBeVisible();
    // Identity loading now signs out before the SPA requests admin data. Issue
    // the protected request explicitly rather than relying on that old waterfall.
    await invited.evaluate(() => fetch('/admin/team'));
    expect(
      (
        await invitee.request.get(new URL('/auth/identity', invited.url()).href)
      ).status(),
    ).toBe(401);
    expect([401, 403]).toContain((await response).status());
  } finally {
    await invitee.close();
  }
});
