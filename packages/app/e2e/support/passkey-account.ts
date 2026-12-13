import { expect, type Browser, type Page } from '@playwright/test';
import { TeamResponse } from '@nennbox/contracts';
import {
  adminApiHeaders,
  newAdminContext,
  signInThroughUi,
} from './admin-session.js';

/** A unique invited account prevents shared-admin mail-code and session races. */
export async function provisionPasskeyAccount(browser: Browser, page: Page) {
  const email = `passkeys-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
  const admin = await newAdminContext(browser);
  const origin = new URL(process.env.NENNBOX_APP_URL!).origin;
  const headers = await adminApiHeaders(admin);
  const invitation = await admin.request.post(
    `${origin}/admin/team/invitations`,
    {
      headers,
      data: { email, role: 'viewer' },
    },
  );
  expect(invitation.status()).toBe(201);
  const { id } = (await invitation.json()) as { id: string };
  const mailpit =
    process.env.NENNBOX_MAILPIT_URL ??
    process.env.COMMUNITY_MAILPIT_BASE_URL ??
    'http://127.0.0.1:8025';
  let link = '';
  try {
    await expect
      .poll(
        async () => {
          const response = await admin.request.get(
            `${mailpit}/api/v1/messages`,
          );
          const list = (await response.json()) as {
            messages?: { ID: string }[];
          };
          for (const item of list.messages ?? []) {
            if (!JSON.stringify(item).includes(email)) continue;
            const body = (await (
              await admin.request.get(`${mailpit}/api/v1/message/${item.ID}`)
            ).json()) as { Text?: string; HTML?: string };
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
    // Target this test's app origin while keeping the mailed token.
    const url = new URL(link);
    await page.goto(`${url.pathname}${url.hash}`);
    await expect(
      page.getByRole('heading', { name: 'Du bist eingeladen' }),
    ).toBeVisible();
    await signInThroughUi(page, email, '/invitation');
    await page
      .getByRole('button', { name: 'Einladung annehmen', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Du bist jetzt Teil des Teams.' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Zur Verwaltung', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible();
  } catch (error) {
    await admin.request.post(`${origin}/admin/team/invitations/${id}/revoke`, {
      headers,
    });
    await admin.close();
    throw error;
  }
  return async () => {
    try {
      const response = await admin.request.get(`${origin}/admin/team`, {
        headers,
      });
      const team = TeamResponse.parse(await response.json());
      const member = team.members.find((item) => item.email === email);
      if (member) {
        const disabled = await admin.request.patch(
          `${origin}/admin/team/members/${member.id}`,
          {
            headers,
            data: { kind: 'status', status: 'disabled' },
          },
        );
        expect(disabled.ok()).toBe(true);
      }
    } finally {
      await admin.close();
    }
  };
}
