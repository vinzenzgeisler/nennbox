import { sendParticipantLink } from './support/participant-link-request.js';
import { mkdir } from 'node:fs/promises';
import { expireStepUp } from './support/database.js';
import { openParticipantSection } from './support/portal-navigation.js';
import { join } from 'node:path';
import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from '@playwright/test';

const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
const route = '/events/historischer-bergpreis-2027/my-entry';
const email = 'paul.hagedorn.001@example.org';

async function capture(page: Page, name: string, width: number) {
  const directory = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({
    path: join(directory, `${name}-${width}.png`),
    fullPage: name !== 'sicherheit',
  });
}

async function openPortal(page: Page, request: APIRequestContext) {
  await page.goto(route);
  await page.getByLabel('E-Mail-Adresse', { exact: true }).fill(email);
  await sendParticipantLink(
    page,
    page.getByRole('button', { name: 'Link per E-Mail erhalten', exact: true }),
  );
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
    page.getByRole('heading', { level: 1, name: 'Hallo Paul', exact: true }),
  ).toBeVisible();
}

test('participant subpages show real document states, no claim and reachable conversations', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await openPortal(page, request);
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await openParticipantSection(page, 'documents');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Deine Unterlagen',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.locator('.nb-participant-document-status.is-missing').first(),
    ).toHaveText('Benötigt');
    await expect(
      page.locator('.nb-participant-document-status.is-missing').first(),
    ).toBeVisible();
    const camera = page.locator('.nb-reg-camera-action').first();
    if (width <= 700) await expect(camera).toBeVisible();
    else await expect(camera).toBeHidden();
    expect(
      await page
        .locator('.nb-participant-document-status')
        .first()
        .evaluate((node) => getComputedStyle(node).textTransform),
    ).toBe('none');
    await expect(page.locator('input[type=file]').first()).toBeEnabled();
    const uploadAction = page
      .locator('.nb-reg-upload-actions label')
      .filter({ visible: true })
      .first();
    expect((await uploadAction.boundingBox())!.height).toBeGreaterThanOrEqual(
      44,
    );
    expect(
      await uploadAction.evaluate((node) =>
        Number.parseFloat(getComputedStyle(node).fontSize),
      ),
    ).toBeGreaterThanOrEqual(16);
    await capture(page, 'unterlagen', width);
    await openParticipantSection(page, 'payment');
    await expect(
      page.getByRole('heading', { name: 'Keine Zahlung fällig', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Jetzt online bezahlen' }),
    ).toHaveCount(0);
    await capture(page, 'zahlungen', width);
    await openParticipantSection(page, 'messages');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Nachrichten und Fragen',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Neue Frage', exact: true }),
    ).toBeVisible();
    await capture(page, 'nachrichten', width);
    await expect(
      page
        .getByRole('navigation', { name: 'Teilnehmernavigation' })
        .getByRole('link', { name: /Nachrichten/ }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page
      .getByRole('link', { name: 'Zurück zur Übersicht', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hallo Paul', exact: true }),
    ).toBeVisible();
  }
});

test('participant security failures stay at the field without unlocking server-protected values', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await openPortal(page, request);
  await expireStepUp(email);
  await page.reload();
  await openParticipantSection(page, 'entry');
  await page
    .getByRole('button', { name: 'Anzeigen', exact: true })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Postleitzahl', { exact: true }).fill('99999');
  await dialog.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  await expect(
    dialog.getByLabel('Postleitzahl', { exact: true }),
  ).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert')).toContainText(
    'Du hast noch 4 Versuche',
  );
  const locked = await (await page.request.get('/public/driver-portal')).json();
  expect(locked.stepUpLocked).toBe(true);
  for (const entry of locked.entries) {
    expect(entry.values).not.toHaveProperty('postalCode');
    expect(entry).not.toHaveProperty('passengers');
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await capture(page, 'sicherheit', width);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await dialog.getByLabel('Postleitzahl', { exact: true }).fill('01309');
  await dialog.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .getByLabel('Land / Herkunft', { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test('participant area uses menu B, real country choices and stable section navigation', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await openPortal(page, request);
  await expect(
    page.getByRole('link', { name: 'Einstellungen öffnen', exact: true }),
  ).toHaveText('PH');
  await expect(
    page.getByRole('combobox', { name: 'Sprache', exact: true }),
  ).toHaveValue('de');
  await page
    .getByRole('combobox', { name: 'Sprache', exact: true })
    .selectOption('en');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Hello Paul', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Language', exact: true })
    .selectOption('de');
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route + '#portal-overview');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hallo Paul' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const main = page.locator('.nb-participant-main');
    const rect = await main.boundingBox();
    expect(rect!.x).toBeGreaterThanOrEqual(20);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width - 20);
    await capture(page, 'start', width);
    const navigation = page.getByRole('navigation', {
      name: 'Teilnehmernavigation',
    });
    if (width === 390) await expect(navigation).toBeHidden();
    else {
      await expect(navigation).toBeVisible();
      await expect(navigation.getByRole('link')).toHaveText([
        'Übersicht',
        'Nennung',
        'Unterlagen',
        'Zahlungen',
        'Einstellungen',
      ]);
      await expect(navigation.locator('[aria-current="page"]')).toHaveText(
        'Übersicht',
      );
    }
    await page
      .getByRole('link', { name: /Angaben ändern/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Deine Nennung',
        exact: true,
      }),
    ).toBeVisible();
    const show = page
      .getByRole('button', { name: 'Anzeigen', exact: true })
      .filter({ visible: true })
      .first();
    if (await show.count()) {
      await show.click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Postleitzahl', { exact: true }).fill('01309');
      await dialog
        .getByRole('button', { name: 'Anzeigen', exact: true })
        .click();
      await expect(dialog).toBeHidden();
    }
    const country = page
      .getByLabel('Land / Herkunft', { exact: true })
      .filter({ visible: true })
      .first();
    await expect(country).toBeVisible();
    await expect(country.locator('option[value="AT"]')).toHaveText(
      'Österreich',
    );
    await capture(page, 'aenderung', width);
    await expect(
      page.locator('.driver-portal-correction').first(),
    ).not.toContainText('Angaben korrigieren');
    await country.selectOption('AT');
    await page
      .getByRole('link', { name: 'Zurück zur Übersicht', exact: true })
      .click();
    await page
      .getByRole('link', { name: /Angaben ändern/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(country).toHaveValue('AT');
    await page
      .getByRole('link', { name: 'Einstellungen öffnen', exact: true })
      .click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Einstellungen',
        exact: true,
      }),
    ).toBeVisible();
    await capture(page, 'einstellungen', width);
    await expect(
      page.getByRole('button', { name: 'Überall abmelden', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'E-Mail-Adresse ändern', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('link', { name: 'Zurück zur Übersicht', exact: true })
      .click();
    await page
      .getByRole('link', { name: /Meine Änderungsanträge/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Deine Änderungsanträge',
        exact: true,
      }),
    ).toBeVisible();
    await capture(page, 'antraege', width);
    if (width !== 390)
      await expect(navigation.locator('[aria-current="page"]')).toHaveText(
        'Nennung',
      );
  }
});
