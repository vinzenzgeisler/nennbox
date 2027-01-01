import { expect, test } from '@playwright/test';
import {
  adminApiHeaders,
  newAdminContext,
  signInThroughUi,
} from './support/admin-session.js';

test('event invitation grants only the selected event after real explicit acceptance', async ({
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  const origin = process.env.NENNBOX_APP_URL!;
  const mailpit = process.env.NENNBOX_MAILPIT_URL!;
  const admin = await newAdminContext(browser);
  const invitee = await browser.newContext({
    locale: 'de-DE',
    baseURL: origin,
  });
  const page = await invitee.newPage();
  const suffix = Date.now() + '-' + Math.random().toString(36).slice(2);
  const email = 'lane444b-scope-' + suffix + '@example.test';
  const headers = await adminApiHeaders(admin);
  try {
    const eventIds: string[] = [];
    for (const name of ['selected', 'other']) {
      const response = await admin.request.post(origin + '/admin/events', {
        headers,
        data: {
          slug: 'scope-' + name + '-' + suffix,
          name: 'Scope ' + name,
          startsOn: '2031-06-01',
          endsOn: '2031-06-01',
        },
      });
      expect(response.status()).toBe(201);
      eventIds.push((await response.json()).id);
    }
    const invitation = await admin.request.post(
      origin + '/admin/team/invitations',
      { headers, data: { email, role: 'admin', eventIds: [eventIds[0]] } },
    );
    expect(invitation.status()).toBe(201);
    let link = '';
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
          const mail = await (
            await request.get(mailpit + '/api/v1/message/' + item.ID)
          ).json();
          link =
            (mail.Text ?? '')
              .split(/\s+/)
              .find((word: string) => word.includes('/invitation#token=')) ??
            '';
          return Boolean(link);
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    await page.goto(link);
    await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
    await signInThroughUi(page, email, '/invitation');
    await expect(
      page.getByRole('button', { name: 'Einladung annehmen', exact: true }),
    ).toBeVisible();
    const accepted = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/auth/invitations/redeem',
    );
    await page
      .getByRole('button', { name: 'Einladung annehmen', exact: true })
      .click();
    expect((await accepted).status()).toBe(204);
    await expect
      .poll(async () =>
        (await invitee.request.get(origin + '/admin/session')).status(),
      )
      .toBe(200);
    const session = await (
      await invitee.request.get(origin + '/admin/session')
    ).json();
    expect(session).toEqual({
      role: 'admin',
      eventIds: [eventIds[0]],
      permissions: expect.any(Array),
    });
    expect([...session.permissions].sort()).toEqual(
      [
        'event:read',
        'entry:read',
        'payment:read',
        'timing:read',
        'role:admin',
        'ticket:read',
        'ticket:write',
        'event:write',
        'class:write',
        'entry:write',
        'entry:inspect',
        'entry:print',
        'payment:write',
        'payment:refund',
        'timing:record',
        'timing:correct',
        'timing:publish',
      ].sort(),
    );
    const visible = await (
      await invitee.request.get(origin + '/admin/events')
    ).json();
    expect(visible.map((event: { id: string }) => event.id)).toEqual([
      eventIds[0],
    ]);
    expect(
      (
        await invitee.request.get(origin + '/admin/events/' + eventIds[0])
      ).status(),
    ).toBe(200);
    const denied = [
      '/admin/events/' + eventIds[1],
      '/admin/events/20000000-0000-4000-8000-000000000099',
      '/admin/team',
      '/admin/organization',
      '/admin/domain',
      '/admin/legal-texts',
      '/admin/organization/payment-recipient',
    ];
    for (const path of denied) {
      const response = await invitee.request.get(origin + path);
      expect(response.status(), path).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
    const scopedHeaders = { Origin: origin };
    const allowedPatch = await invitee.request.patch(
      origin + '/admin/events/' + eventIds[0],
      { headers: scopedHeaders, data: { name: 'Scope selected updated' } },
    );
    expect(allowedPatch.status()).toBe(200);
    const crossBody = await invitee.request.post(
      origin + '/admin/events/' + eventIds[0] + '/payments/bulk',
      {
        headers: scopedHeaders,
        data: {
          action: 'remind',
          invoiceIds: ['20000000-0000-4000-8000-000000000098'],
          reason: 'Scope check',
        },
      },
    );
    expect(crossBody.status()).toBe(404);
  } finally {
    await invitee.close();
    await admin.close();
  }
});
