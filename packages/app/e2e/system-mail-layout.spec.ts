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
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

const api =
  process.env.NENNBOX_API_URL ??
  process.env.COMMUNITY_API_BASE_URL ??
  'http://localhost:3000';
const mailpit =
  process.env.NENNBOX_MAILPIT_URL ??
  process.env.COMMUNITY_MAILPIT_BASE_URL ??
  'http://localhost:8025';

type Mail = { ID: string; Subject: string; HTML: string; Text: string };

async function delivered(
  request: APIRequestContext,
  address: string,
  marker: string,
): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(`${mailpit}/api/v1/search`, {
          params: { query: `to:${address}` },
        });
        expect(response.ok()).toBe(true);
        const { messages = [] } = (await response.json()) as {
          messages?: { ID: string }[];
        };
        for (const { ID } of messages) {
          const detail = await request.get(`${mailpit}/api/v1/message/${ID}`);
          expect(detail.ok()).toBe(true);
          const mail = (await detail.json()) as Mail;
          if (`${mail.Subject}\n${mail.Text}\n${mail.HTML}`.includes(marker)) {
            found = { ...mail, ID };
            return true;
          }
        }
        return false;
      },
      {
        timeout: 60_000,
        message: `Delivered system mail to ${address}: ${marker}`,
      },
    )
    .toBe(true);
  return found!;
}

/** Inspect Mailpit's actual received HTML, not a local renderer or mocked SMTP. */
async function inspectMail(
  page: Page,
  mail: Mail,
  linkPath: string,
  name: string,
): Promise<string> {
  expect(mail.HTML).toBeTruthy();
  expect(mail.HTML).toContain('bgcolor="#1F4AA8"');
  expect(
    mail.Text.trim(),
    'every delivered mail has a plain-text alternative',
  ).not.toBe('');
  expect(mail.Text).not.toMatch(/<\/?(?:html|table|p|a)\b[^>]*>/i);
  expect(mail.Text).not.toMatch(/{{[^}]+}}/);
  await page.goto(`${mailpit}/view/${mail.ID}`);
  await page.getByRole('tab', { name: 'HTML', exact: true }).click();
  const preview = page.locator('#preview-html');
  const body = page.frameLocator('#preview-html');
  const layout = body.locator('table[data-mail-layout]');
  await expect(layout).toHaveCount(1);
  await expect(body.getByRole('heading', { level: 1 })).toHaveText(
    mail.Subject,
  );
  await expect(
    body.getByText('Gesendet mit NENNBOX', { exact: true }),
  ).toBeVisible();
  await expect(layout).toHaveCSS('max-width', '600px');

  const links = body.locator('a[href]');
  expect(
    await links.count(),
    'mail contains an actionable link',
  ).toBeGreaterThan(0);
  let actionUrl = '';
  for (const link of await links.all()) {
    const href = await link.getAttribute('href');
    expect(href, 'absolute, usable mail link').toMatch(/^https?:\/\//);
    const url = new URL(href!);
    expect(
      (await link.innerText()).trim(),
      'link has a readable label',
    ).not.toBe('');
    if (url.pathname === linkPath) actionUrl = url.href;
  }
  expect(actionUrl, `received ${linkPath} action link`).not.toBe('');
  expect(mail.Text, 'action URL also works without HTML').toContain(actionUrl);

  for (const width of [600, 390]) {
    await test.step(`${name}: received HTML at ${width}px`, async () => {
      // Size only Mailpit's preview frame: its surrounding app has its own gutters.
      // Measuring the frame viewport avoids mistaking Mailpit chrome for mail overflow.
      await preview.evaluate((element, viewportWidth) => {
        element.style.width = `${viewportWidth}px`;
        element.style.maxWidth = 'none';
      }, width);
      await expect
        .poll(() => body.locator('html').evaluate(() => window.innerWidth))
        .toBe(width);
      const dimensions = await layout.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          width: rect.width,
          left: rect.left,
          right: rect.right,
          viewport: window.innerWidth,
          scroll: Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ),
        };
      });
      expect(dimensions.width).toBeGreaterThan(0);
      expect(dimensions.width).toBeLessThanOrEqual(600);
      expect(dimensions.left).toBeGreaterThanOrEqual(0);
      expect(dimensions.right).toBeLessThanOrEqual(dimensions.viewport + 1);
      expect(
        dimensions.scroll,
        'mail has no horizontal scrolling',
      ).toBeLessThanOrEqual(width + 1);
      for (const link of await links.all()) {
        await expect(link).toBeVisible();
        const bounds = await link.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, height: rect.height };
        });
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width + 1);
        expect(bounds.height).toBeGreaterThan(0);
      }
      await test.info().attach(`${name}-${width}`, {
        body: await preview.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      });
    });
  }

  await page.getByRole('tab', { name: 'Text', exact: true }).click();
  const text = page.locator('#nav-plain-text');
  await expect(text).toBeVisible();
  await expect(text).toContainText(mail.Text.trim());
  await expect(text).toContainText(actionUrl);
  return actionUrl;
}

test('delivered registration, status and participant-access mails fit 600px and 390px in Mailpit', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  await signInAsAdmin(page);
  const headers = await adminApiHeaders(page.context());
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
  const slug = `mail-layout-${suffix}`;
  const eventName = `Historische Rallye mit einer langen Veranstaltungsbezeichnung ${suffix}`;
  const email = `mail-layout-${suffix}@example.test`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: eventName,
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
      name: 'Historische Fahrzeuge',
      code: 'HIS',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: 10,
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
  const terms = 'Ich akzeptiere die Teilnahmebedingungen des Mail-Layouttests.';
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
  await call(`/admin/events/${event.id}/registration-form-config`, 'PUT', {
    branding: {
      logoLightObjectId: null,
      logoDarkObjectId: null,
      headerImageObjectId: null,
      primaryColor: '#1F4AA8',
      accentColor: '#F5C518',
      headingFont: 'archivo',
      corners: 'rounded',
    },
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  const organization = await call('/admin/organization');
  const submission = await request.post(
    `${api}/public/organizations/${organization.id}/events/${slug}/registration/submissions`,
    {
      data: {
        submissionId: randomUUID(),
        formVersion: '1.0',
        language: 'de',
        eventSlug: slug,
        person: {
          firstName: 'Alexandra',
          lastName: `Mailtest ${suffix}`,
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
  expect(submission.status(), await submission.text()).toBe(202);
  const { entries } = (await submission.json()) as {
    entries: { entryId: string }[];
  };
  const mailPage = await browser.newPage({
    viewport: { width: 1000, height: 1000 },
  });
  // Participant actions run without the administrator's cookies.
  const driver = await browser.newPage({ locale: 'de-DE' });
  try {
    const verification = await delivered(
      request,
      email,
      '/registration/verify',
    );
    const verifyUrl = await inspectMail(
      mailPage,
      verification,
      '/registration/verify',
      'registration-verification',
    );
    // Use the canonical URL exactly as delivered, including its real token.
    await driver.goto(verifyUrl);
    await expect(driver.getByRole('status')).toContainText('E-Mail bestätigt');

    await call(`/admin/entries/${entries[0]!.entryId}/transitions`, 'POST', {
      transition: 'acceptance',
      status: 'accepted',
      reason: 'Mail-Layouttest',
    });
    const status = await delivered(
      request,
      email,
      `Deine Nennung ist zugelassen: ${eventName}`,
    );
    expect(status.Text).toContain(eventName);
    const portalPath = `/events/${slug}/my-entry`;
    const portalUrl = await inspectMail(
      mailPage,
      status,
      portalPath,
      'acceptance-status',
    );
    // #291: the status mail carries a personal link that opens the portal directly.
    expect(new URL(portalUrl).hash).toMatch(/^#token=/);
    await driver.goto(portalUrl);
    await expectParticipantReady(driver, eventName);
    // The plain request page (no token) still mails a fresh access link.
    // #291 mails at most one new link per minute and registration: the status
    // mail just minted one, so wait it out before asking for another.
    await mailPage.waitForTimeout(61_000);
    const anonymous = await (
      await browser.newContext({ locale: 'de-DE' })
    ).newPage();
    try {
      await anonymous.goto(new URL(portalUrl).origin + portalPath);
      await expect(
        anonymous.getByRole('heading', {
          name: 'Zugang zu deinem Teilnehmerbereich',
          exact: true,
        }),
      ).toBeVisible();
      await anonymous.getByLabel('E-Mail-Adresse').fill(email);
      await sendParticipantLink(
        anonymous,
        anonymous.getByRole('button', { name: 'Link per E-Mail erhalten' }),
      );
      await expect(
        anonymous.getByText('Bitte prüfe dein Postfach'),
      ).toBeVisible();
    } finally {
      await anonymous.context().close();
    }

    const access = await delivered(
      request,
      email,
      `Deine Nennung: ${eventName}`,
    );
    const accessUrl = await inspectMail(
      mailPage,
      access,
      portalPath,
      'participant-access',
    );
    expect(new URL(accessUrl).hash).toMatch(/^#token=/);
    await driver.goto(accessUrl);
    await expectParticipantReady(driver, eventName);
    await openParticipantSection(driver, 'entry');
    await expect(driver.locator(`#entry-${entries[0]!.entryId}`)).toContainText(
      'Zugelassen',
    );
    expect(driver.url()).not.toContain('token=');
  } finally {
    await driver.close();
    await mailPage.close();
  }
});
