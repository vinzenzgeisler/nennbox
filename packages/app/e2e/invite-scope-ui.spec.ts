import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  adminApiHeaders,
  newAdminContext,
  signInThroughUi,
} from './support/admin-session.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

async function invitationLink(request: APIRequestContext, email: string) {
  const mailpit = process.env.NENNBOX_MAILPIT_URL!;
  let link = '';
  let text = '';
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
        text = mail.Text ?? '';
        link =
          text
            .split(/\s+/)
            .find((word: string) => word.includes('/invitation#token=')) ?? '';
        return Boolean(link);
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  return { link, text };
}

test('an admin invites a member to one event; the member sees and reaches only that event', async ({
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  const origin = process.env.NENNBOX_APP_URL!;
  const admin = await newAdminContext(browser);
  const invitee = await browser.newContext({
    locale: 'de-DE',
    baseURL: origin,
  });
  const suffix = Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const email = 'invite-scope-ui-' + suffix + '@example.test';
  const names = {
    chosen: 'Scope UI Gewählt ' + suffix,
    other: 'Scope UI Fremd ' + suffix,
  };
  const slugs = {
    chosen: 'scope-ui-a-' + suffix,
    other: 'scope-ui-b-' + suffix,
  };
  const ids: Partial<Record<'chosen' | 'other', string>> = {};
  try {
    const headers = await adminApiHeaders(admin);
    for (const key of ['chosen', 'other'] as const) {
      const created = await admin.request.post(origin + '/admin/events', {
        headers,
        data: {
          slug: slugs[key],
          name: names[key],
          startsOn: '2031-06-01',
          endsOn: '2031-06-01',
        },
      });
      expect(created.status()).toBe(201);
      ids[key] = (await created.json()).id;
    }
    const page = await admin.newPage();
    await page.goto('/app');
    await openProfileEntry(page, 'Einstellungen');
    await openSettingsCard(page, 'Team & Rollen');
    await page.getByRole('button', { name: 'Person einladen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'E-Mail-Adresse' }).fill(email);
    await dialog.getByRole('radio', { name: /Administrator/ }).check();
    await expect(
      dialog.getByRole('radio', { name: /Ganzer Verein/ }),
    ).toBeChecked();
    await dialog
      .getByRole('radio', { name: /Bestimmte Veranstaltungen/ })
      .check();
    const send = dialog.getByRole('button', {
      name: 'Einladung senden',
      exact: true,
    });
    await expect(send).toBeDisabled();
    await dialog.getByRole('checkbox', { name: names.chosen }).check();
    await expect(send).toBeEnabled();
    await send.click();
    await expect(
      page.getByText('Einladung wurde gesendet.', { exact: true }),
    ).toBeVisible();
    const row = page.getByRole('listitem').filter({ hasText: email });
    await expect(row).toContainText(names.chosen);
    await expect(row).not.toContainText('Ganzer Verein');

    const { link, text } = await invitationLink(request, email);
    expect(text).toContain('Zugang nur zu: ' + names.chosen + '.');
    expect(text).not.toContain(names.other);
    const member = await invitee.newPage();
    await member.goto(link);
    await expect(
      member.getByText('Zugang nur zu: ' + names.chosen + '.'),
    ).toBeVisible();
    await expect(member.getByText(names.other)).toHaveCount(0);
    await expect(member.getByText(/ohne Verein, Team/)).toBeVisible();
    await signInThroughUi(member, email, '/invitation');
    await member
      .getByRole('button', { name: 'Einladung annehmen', exact: true })
      .click();
    await member.getByRole('button', { name: 'Zur Verwaltung' }).click();
    await expect(
      member.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible({ timeout: 60_000 });

    // Only the chosen event is offered; club areas are neither listed nor reachable.
    await member.goto('/app/events/' + slugs.chosen + '/entries');
    await expect(
      member.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible();
    await openProfileEntry(member, 'Einstellungen');
    await expect(
      member.getByRole('link', {
        name: /Team & Rollen|Vereinsdaten|Domain|Rechtstexte|Zahlungsarten|Teilnehmer-Gedächtnis|Module|Sicherheitsregeln/,
      }),
    ).toHaveCount(0);
    await expect(
      member.getByText(
        /Team & Rollen|Vereinsdaten|Rechtstexte|Teilnehmer-Gedächtnis/,
      ),
    ).toHaveCount(0);
    for (const name of [
      'Formular',
      'Teilnehmerbereich',
      'E-Mail-Vorlagen',
      'Erscheinungsbild',
    ])
      await expect(
        member.getByRole('link', { name, exact: true }),
      ).toBeVisible();
    const clubPath = origin + '/admin/organization/registration-form-config';
    const otherPath =
      origin + '/admin/events/' + ids.other + '/registration-form-config';
    const clubBefore = await (await admin.request.get(clubPath)).json();
    const otherBefore = await (await admin.request.get(otherPath)).json();
    await openSettingsCard(member, 'Formular');
    const scope = member.getByRole('combobox', {
      name: 'Geltungsbereich',
      exact: true,
    });
    await expect(scope).toHaveValue('event');
    await expect(scope.locator('option')).toHaveCount(1);
    await expect(scope.locator('option[value="organization"]')).toHaveCount(0);
    await member
      .getByRole('radiogroup', { name: 'Telefon', exact: true })
      .getByLabel('Pflicht', { exact: true })
      .check();
    const saved = member.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname ===
          '/admin/events/' + ids.chosen + '/registration-form-config',
    );
    await member
      .getByRole('button', { name: 'Änderungen speichern', exact: true })
      .click();
    expect((await saved).status()).toBe(200);
    const ownConfig = await (
      await invitee.request.get(
        origin + '/admin/events/' + ids.chosen + '/registration-form-config',
      )
    ).json();
    expect(ownConfig.config.fields.phone.state).toBe('required');
    expect(await (await admin.request.get(clubPath)).json()).toEqual(
      clubBefore,
    );
    expect(await (await admin.request.get(otherPath)).json()).toEqual(
      otherBefore,
    );
    await member.goto('/app/events/' + slugs.chosen + '/settings/team');
    await expect(
      member.getByRole('heading', { name: 'Seite nicht gefunden' }),
    ).toBeVisible();
    await expect(member.getByText('Team verwalten')).toHaveCount(0);
    await member.goto('/app/events/' + slugs.other + '/entries');
    await expect(
      member.getByRole('heading', { name: 'Seite nicht gefunden' }),
    ).toBeVisible();
    await expect(member.getByText(names.other)).toHaveCount(0);
  } finally {
    await invitee.close();
    await admin.close();
  }
});
