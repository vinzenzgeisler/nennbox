import { sendParticipantLink } from './support/participant-link-request.js';
import {
  expectParticipantReady,
  openParticipantSection,
} from './support/portal-navigation.js';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

const api =
  process.env.NENNBOX_API_URL ??
  process.env.COMMUNITY_API_BASE_URL ??
  'http://localhost:3000';
const mailpit =
  process.env.NENNBOX_MAILPIT_URL ??
  process.env.COMMUNITY_MAILPIT_BASE_URL ??
  'http://localhost:8025';
const screenshots =
  process.env.PARTICIPANT_NOTIFICATION_SCREENSHOT_DIR ??
  resolve('test-results/participant-notifications');

type Mail = { ID: string; Subject: string; Text?: string; HTML?: string };
async function delivered(
  request: APIRequestContext,
  address: string,
  marker: string,
): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(
      async () => {
        const list = await request.get(`${mailpit}/api/v1/search`, {
          params: { query: `to:${address}` },
        });
        expect(list.ok()).toBe(true);
        const { messages = [] } = (await list.json()) as {
          messages?: { ID: string }[];
        };
        for (const summary of messages) {
          const response = await request.get(
            `${mailpit}/api/v1/message/${summary.ID}`,
          );
          expect(response.ok()).toBe(true);
          const message = (await response.json()) as Mail;
          if (
            `${message.Subject}\n${message.Text ?? ''}\n${message.HTML ?? ''}`.includes(
              marker,
            )
          ) {
            found = { ...message, ID: summary.ID };
            return true;
          }
        }
        return false;
      },
      { timeout: 60_000, message: `Mailpit delivery to ${address}: ${marker}` },
    )
    .toBe(true);
  return found!;
}
function absoluteLink(message: Mail, path: string): string {
  const links =
    `${message.Text ?? ''}\n${message.HTML ?? ''}`.match(
      /https?:\/\/[^\s"<>]+/g,
    ) ?? [];
  const link = links.find((candidate) => new URL(candidate).pathname === path);
  expect(link, `absolute ${path} link in delivered mail`).toBeTruthy();
  return link!;
}
async function evidence(page: Page, name: string) {
  mkdirSync(screenshots, { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.screenshot({
      path: resolve(screenshots, `${name}-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
}

test('status mail links to the real portal; driver notes and class waitlist position are visible', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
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
    const response = await request.fetch(`${api}${path}`, {
      method,
      headers,
      ...(data === undefined ? {} : { data }),
    });
    expect(
      response.status(),
      `${method} ${path}: ${await response.text()}`,
    ).toBe(status);
    return response.json();
  };
  const suffix = randomUUID().slice(0, 8);
  const slug = `notifications-${suffix}`;
  const eventName = `Benachrichtigungs-Rallye ${suffix}`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      languages: ['de'],
      slug,
      name: eventName,
      startsOn: '2027-06-01',
      endsOn: '2027-06-02',
    },
    201,
  );
  const klass = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Historische Fahrzeuge',
      code: 'HIS',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: 1,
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
  const terms =
    'Ich akzeptiere die Teilnahmebedingungen des Benachrichtigungstests.';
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
  const organization = await call('/admin/organization');
  const submit = async (email: string, firstName: string) => {
    const response = await request.post(
      `${api}/public/organizations/${organization.id}/events/${slug}/registration/submissions`,
      {
        data: {
          submissionId: randomUUID(),
          formVersion: '1.0',
          language: 'de',
          eventSlug: slug,
          person: {
            firstName,
            lastName: `Test ${suffix}`,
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
    expect(response.status(), await response.text()).toBe(202);
    return response.json() as Promise<{
      entries: {
        entryId: string;
        status: string;
        waitlistPosition: number | null;
      }[];
    }>;
  };
  const acceptedAddress = `accepted-${suffix}@example.test`;
  const first = (await submit(acceptedAddress, 'Fiona')).entries[0]!;
  expect(first.status).toBe('pending');
  // Verify the real registration link before the office changes acceptance status.
  const verification = await delivered(
    request,
    acceptedAddress,
    '/registration/verify',
  );
  await page.goto(absoluteLink(verification, '/registration/verify'));
  await expect(page.getByRole('status')).toContainText('E-Mail bestätigt');
  const publicNote = `Bitte bringe deinen historischen Fahrzeugpass mit. ${suffix}`;
  const privateNote = `Nur intern: Organisationsvermerk ${suffix}`;
  await call(`/admin/entries/${first.entryId}/actions`, 'POST', {
    kind: 'note',
    visibility: 'driver',
    text: publicNote,
  });
  await call(`/admin/entries/${first.entryId}/actions`, 'POST', {
    kind: 'note',
    visibility: 'internal',
    text: privateNote,
  });
  await call(`/admin/entries/${first.entryId}/transitions`, 'POST', {
    transition: 'acceptance',
    status: 'accepted',
    reason: `Nennung geprüft ${suffix}`,
  });
  const statusMail = await delivered(
    request,
    acceptedAddress,
    `Deine Nennung ist zugelassen: ${eventName}`,
  );
  expect(statusMail.Text).toContain(eventName);
  expect(statusMail.Text).toContain('Fiona');
  expect(statusMail.Text).not.toContain(privateNote);
  expect(statusMail.Text).not.toMatch(/{{[^}]+}}/);
  expect(statusMail.Text).toMatch(
    /Zu deiner Nennung: https?:\/\/\S+\/my-entry#token=\S+/,
  );
  expect(statusMail.Text).not.toMatch(/Zugangslink|auf Anfrage/);
  expect(statusMail.HTML).toMatch(
    /<a href="[^"]+\/my-entry#token=[^"]+"[^>]*>[\s\S]*?<span[^>]*>Zu deiner Nennung<\/span>/,
  );
  const portalPath = `/events/${slug}/my-entry`;
  const portalLink = absoluteLink(statusMail, portalPath);
  // #291: every participant mail carries a personal link; the token sits in
  // the fragment, so it never reaches referrers or server logs.
  expect(new URL(portalLink).hash).toMatch(/^#token=/);

  const mailPage = await browser.newPage();
  const driverContext = await browser.newContext({ locale: 'de-DE' });
  const driver = await driverContext.newPage();
  try {
    await mailPage.goto(`${mailpit}/view/${statusMail.ID}`);
    await expect(
      mailPage.getByText(statusMail.Subject, { exact: true }).first(),
    ).toBeVisible();
    await evidence(mailPage, 'status-mail');
    // Follow the URL as delivered, without rewriting the origin to hide a canonical-URL bug.
    // #291: the mailed personal link opens the portal directly, no second link.
    await driver.goto(portalLink);
    await expectParticipantReady(driver, eventName);
    await openParticipantSection(driver, 'entry');
    await expect(driver.locator(`#entry-${first.entryId}`)).toContainText(
      'Zugelassen',
    );
    await expect(driver.getByText(publicNote, { exact: true })).toBeVisible();
    await expect(driver.getByText(privateNote, { exact: true })).toHaveCount(0);
    expect(driver.url()).not.toContain('token=');
    await evidence(driver, 'portal-accepted-note');

    // Capacity is one: a second real submission must receive class-relative position one.
    const waitingAddress = `waiting-${suffix}@example.test`;
    const waiting = (await submit(waitingAddress, 'Wanda')).entries[0]!;
    expect(waiting.status).toBe('waitlisted');
    expect(waiting.waitlistPosition).toBe(1);
    const waitingNote = `Du stehst auf der Warteliste. Wir melden uns bei einem freien Platz. ${suffix}`;
    await call(`/admin/entries/${waiting.entryId}/actions`, 'POST', {
      kind: 'note',
      visibility: 'driver',
      text: waitingNote,
    });
    const waitingVerification = await delivered(
      request,
      waitingAddress,
      '/registration/verify',
    );
    await page.goto(absoluteLink(waitingVerification, '/registration/verify'));
    await expect(page.getByRole('status')).toContainText('E-Mail bestätigt');
    await openParticipantSection(driver, 'settings');
    await driver.getByRole('button', { name: 'Abmelden', exact: true }).click();
    await driver.goto(portalLink);
    await driver.getByLabel('E-Mail-Adresse').fill(waitingAddress);
    await sendParticipantLink(
      driver,
      driver.getByRole('button', { name: 'Link per E-Mail erhalten' }),
    );
    await expect(driver.getByText('Bitte prüfe dein Postfach')).toBeVisible();
    const waitingAccess = await delivered(
      request,
      waitingAddress,
      '/my-entry#token=',
    );
    await driver.goto(absoluteLink(waitingAccess, portalPath));
    await expectParticipantReady(driver, eventName);
    await openParticipantSection(driver, 'entry');
    const waitingEntry = driver.locator(`#entry-${waiting.entryId}`);
    await expect(waitingEntry).toContainText(
      'Warteliste (Historische Fahrzeuge):',
    );
    await expect(waitingEntry).toContainText('Platz 1');
    // No claim while waiting: no "Bezahlt 0,00 €", no payment reference.
    await openParticipantSection(driver, 'payment');
    const payment = driver.locator('section', {
      has: driver.getByRole('heading', { name: 'Keine Zahlung fällig' }),
    });
    await expect(payment).toContainText(
      'Keine Zahlung fällig, solange du auf der Warteliste stehst',
    );
    await expect(driver.getByText('Verwendungszweck')).toHaveCount(0);
    await expect(driver.getByRole('heading', { name: 'Bezahlt' })).toHaveCount(
      0,
    );
    await openParticipantSection(driver, 'entry');
    await expect(
      waitingEntry.getByText(waitingNote, { exact: true }),
    ).toBeVisible();
    await expect(driver.getByText(publicNote, { exact: true })).toHaveCount(0);
    await expect(driver.getByText(privateNote, { exact: true })).toHaveCount(0);
    await evidence(driver, 'portal-waitlist-note');
  } finally {
    await driverContext.close();
    await mailPage.close();
  }
});
