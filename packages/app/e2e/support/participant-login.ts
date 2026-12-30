import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** Sign in through the mail link. One address gets one access mail per cooldown: every spec uses its own seeded participant. */
export async function openParticipantPortal(
  page: Page,
  request: APIRequestContext,
  email: string,
  greeting: string,
) {
  const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
  const search =
    mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + email);
  const previous = await (await request.get(search)).json();
  const seen = new Set(
    (previous.messages ?? []).map((message: { ID: string }) => message.ID),
  );
  await page.goto('/events/historischer-bergpreis-2027/my-entry');
  await page.getByLabel('E-Mail-Adresse', { exact: true }).fill(email);
  const send = page.getByRole('button', {
    name: 'Link per E-Mail erhalten',
    exact: true,
  });
  const sent = page.getByText('Bitte prüfe dein Postfach');
  // The API allows 6 link requests per organization and minute; parallel specs can exhaust it.
  // A refused request sends no mail, so ask again once the window has passed.
  for (let attempt = 1; ; attempt++) {
    await send.click();
    await expect(sent.or(page.getByRole('alert'))).toBeVisible();
    if (await sent.isVisible()) break;
    expect(attempt, 'access link request kept being refused').toBeLessThan(5);
    await page.waitForTimeout(15_000);
  }
  await expect(sent).toBeVisible();
  let link = '';
  const newLink = async () => {
    const list = await (
      await request.get(
        mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + email),
      )
    ).json();
    for (const message of list.messages ?? []) {
      if (seen.has(message.ID)) continue;
      const mail = await (
        await request.get(mailpit + '/api/v1/message/' + message.ID)
      ).json();
      const candidate = (mail.Text as string | undefined)?.match(
        /https?:\/\/[^\s"<>]*my-entry[^\s"<>]*token=[^\s"<>]*/,
      )?.[0];
      if (candidate) {
        link = candidate;
        return true;
      }
    }
    return false;
  };
  // The API mints one link per minute and group and silently skips a request while another mail
  // (status, document or bulk mail of a parallel spec) holds that minute: ask again after it.
  try {
    await expect.poll(newLink, { timeout: 20_000 }).toBe(true);
  } catch {
    await page
      .getByRole('button', { name: 'Link erneut schicken', exact: true })
      .click({ timeout: 70_000 });
    await expect.poll(newLink, { timeout: 40_000 }).toBe(true);
  }
  await page.goto(link);
  await expect(
    page.getByRole('heading', { level: 1, name: greeting, exact: true }),
  ).toBeVisible();
}
