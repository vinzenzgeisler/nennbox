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
  await page
    .getByRole('button', { name: 'Link per E-Mail erhalten', exact: true })
    .click();
  await expect(page.getByText('Bitte prüfe dein Postfach')).toBeVisible();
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
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  await page.goto(link);
  await expect(
    page.getByRole('heading', { level: 1, name: greeting, exact: true }),
  ).toBeVisible();
}
