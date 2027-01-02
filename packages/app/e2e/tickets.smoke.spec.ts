import { sendParticipantLink } from './support/participant-link-request.js';
import {
  expectParticipantReady,
  openParticipantSection,
} from './support/portal-navigation.js';
import { expect, test, type Page } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
const shots = process.env.TICKET_SCREENSHOT_DIR;

async function screenshotWidths(page: Page, name: string) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  for (const width of [1440, 1024, 390]) {
    const context = await page
      .context()
      .browser()!
      .newContext({
        storageState: await page.context().storageState(),
        viewport: { width, height: 900 },
        isMobile: width === 390,
        hasTouch: width === 390,
        locale: 'de-DE',
      });
    try {
      const view = await context.newPage();
      await view.goto(page.url());
      await view.getByRole('heading', { level: 1 }).waitFor();
      await expect(view.getByText('Deine Nennung wird geladen …')).toBeHidden();
      await view
        .getByRole('button', { name: /^Anreise / })
        .first()
        .click();
      await expect(view.locator('.nb-ticket-thread')).toBeVisible();
      await view
        .locator('.nb-tickets')
        .screenshot({ path: `${shots}/${name}-detail-${width}.png` });
      await view.screenshot({
        path: `${shots}/${name}-${width}.png`,
        fullPage: true,
      });
      expect(
        await view.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await context.close();
    }
  }
}

test('participant question, office reply and internal note stay in their authorized conversation', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  await signInAsAdmin(page);
  const headers = {
    ...(await adminApiHeaders(page.context())),
    'content-type': 'application/json',
  };
  const call = async (
    path: string,
    method = 'GET',
    data?: unknown,
    status = 200,
  ) => {
    const response = await request.fetch(api + path, {
      method,
      headers,
      ...(data === undefined ? {} : { data }),
    });
    expect(response.status(), await response.text()).toBe(status);
    return response.json();
  };
  await ensurePaymentRecipient(call);
  const suffix = randomUUID().slice(0, 8);
  const slug = `tickets-${suffix}`;
  const email = `tickets-${suffix}@example.test`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: `Ticket Rallye ${suffix}`,
      startsOn: '2027-06-01',
      languages: ['de'],
      endsOn: '2027-06-02',
    },
    201,
  );
  const klass = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Rallye',
      code: 'RAL',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: null,
      closed: false,
    },
    201,
  );
  await call(`/admin/events/${event.id}/pricing/${klass.id}`, 'PUT', {
    baseCents: 0,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  const terms = 'Teilnahmebedingungen Ticket-Test';
  const hash = createHash('sha256').update(terms).digest('hex');
  await call(`/admin/events/${event.id}/consents`, 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text: terms,
        hash,
        required: true,
      },
    ],
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  const org = await call('/admin/organization');
  const submitted = await request.post(
    `${api}/public/organizations/${org.id}/events/${slug}/registration/submissions`,
    {
      data: {
        submissionId: randomUUID(),
        formVersion: '1.0',
        language: 'de',
        eventSlug: slug,
        person: {
          firstName: 'Fiona',
          lastName: 'Ticket',
          email,
          dateOfBirth: '1990-01-01',
        },
        entries: [
          {
            classId: klass.id,
            vehicle: {
              make: 'Lancia',
              model: 'Stratos',
              year: 1974,
              registration: null,
            },
          },
        ],
        consents: [
          { key: 'participation', version: '1', hash, accepted: true },
        ],
      },
    },
  );
  expect(submitted.status(), await submitted.text()).toBe(202);
  const mailLink = async (marker: string) => {
    let link = '';
    await expect
      .poll(
        async () => {
          const list = await request.get(`${mailpit}/api/v1/search`, {
            params: { query: `to:${email}` },
          });
          for (const summary of (await list.json()).messages ?? []) {
            const response = await request.get(
              `${mailpit}/api/v1/message/${summary.ID}`,
            );
            const mail = await response.json();
            link =
              `${mail.Text ?? ''}\n${mail.HTML ?? ''}`
                .match(/https?:\/\/[^\s"<>]+/g)
                ?.find((url: string) => url.includes(marker)) ?? '';
            if (link) return true;
          }
          return false;
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    return link;
  };
  await page.goto(await mailLink('/registration/verify'));
  await expect(page.getByRole('status')).toContainText('E-Mail bestätigt');
  const guestContext = await browser.newContext({ locale: 'de-DE' });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(`/events/${slug}/my-entry`);
    await guest.getByLabel('E-Mail-Adresse').fill(email);
    await sendParticipantLink(
      guest,
      guest.getByRole('button', { name: 'Link per E-Mail erhalten' }),
    );
    await expect(guest.getByText('Bitte prüfe dein Postfach')).toBeVisible();
    await guest.goto(await mailLink('/my-entry#token='));
    await expectParticipantReady(guest, event.name);
    await openParticipantSection(guest, 'messages');
    // Controls are exercised below after the ticket component is loaded.
    await guest
      .getByRole('button', { name: 'Neue Frage', exact: true })
      .click();
    await guest
      .getByLabel('Betreff', { exact: true })
      .fill(`Anreise ${suffix}`);
    await guest
      .getByLabel('Nachricht', { exact: true })
      .fill('Kann ich am Freitag anreisen?');
    // The typed question can be on screen before the server has stored it: wait for the create
    // request, then read the office list.
    const created = guest.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/public/driver-portal/tickets',
    );
    await guest
      .getByRole('button', { name: 'Frage senden', exact: true })
      .click();
    expect((await created).status()).toBe(201);
    await expect(
      guest.getByText('Kann ich am Freitag anreisen?', { exact: true }),
    ).toBeVisible();
    await screenshotWidths(guest, 'portal-ticket');
    const result = await call(`/admin/tickets?eventId=${event.id}`);
    const ticket = result.tickets.find(
      (row: { subject: string }) => row.subject === `Anreise ${suffix}`,
    );
    expect(ticket).toBeTruthy();
    await call(
      `/admin/tickets/${ticket.id}/messages`,
      'POST',
      { body: 'Nur intern: Schranke prüfen', internal: true },
      201,
    );
    await call(
      `/admin/tickets/${ticket.id}/messages`,
      'POST',
      { body: 'Ja, ab Freitag 17 Uhr.', internal: false },
      201,
    );
    await guest.reload();
    await guest
      .getByRole('button', { name: `Anreise ${suffix}`, exact: true })
      .click();
    await expect(
      guest.getByText('Ja, ab Freitag 17 Uhr.', { exact: true }),
    ).toBeVisible();
    await expect(guest.getByText('Nur intern: Schranke prüfen')).toHaveCount(0);
    await screenshotWidths(guest, 'portal-reply');
    await page.goto('/app');
    await page
      .getByRole('combobox', { name: 'Veranstaltung' })
      .selectOption(event.id);
    await page
      .getByRole('button', { name: /^Tickets/ })
      .first()
      .click();
    await expect(
      page.getByText(`Anreise ${suffix}`, { exact: true }).first(),
    ).toBeVisible();
    await page.getByText(`Anreise ${suffix}`, { exact: true }).first().click();
    await expect(
      page.getByText('Nur intern: Schranke prüfen', { exact: true }),
    ).toBeVisible();
    await screenshotWidths(page, 'office-ticket');
  } finally {
    await guestContext.close();
  }
});
