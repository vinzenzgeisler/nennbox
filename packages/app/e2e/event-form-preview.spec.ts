import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

test('draft form preview is admin-only and cannot submit, mail, upload or pay', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  await signInAsAdmin(page);
  const headers = await adminApiHeaders(page.context());
  const call = async (
    path: string,
    method: string,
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
  const slug = 'preview430-' + randomUUID().slice(0, 8);
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: 'Formular-Vorschau Rallye',
      startsOn: '2027-06-01',
      endsOn: '2027-06-02',
    },
    201,
  );
  await call(
    '/admin/events/' + event.id + '/classes',
    'POST',
    {
      name: 'Vorschau Tourenwagen',
      code: 'P430',
      vehicleType: 'car',
      sortOrder: 0,
      closed: false,
      maxParticipants: null,
    },
    201,
  );
  await call('/admin/events/' + event.id + '/registration-form-config', 'PUT', {
    welcomeText: 'Willkommen zur echten Formular-Vorschau.',
    fields: { requestedStartNumber: { state: 'optional' } },
    organizerNotice: 'Bitte Anreisehinweise beachten.',
    customFields: [
      {
        key: 'preview_photo',
        type: 'file',
        label: { de: 'Vorschau-Foto', en: 'Preview photo' },
        required: false,
      },
    ],
  });
  const endpoint = '/admin/events/by-slug/' + slug + '/registration-preview';
  const outsider = await browser.newContext();
  expect((await outsider.request.get(api + endpoint)).status()).toBe(401);
  const outsidePage = await outsider.newPage();
  await outsidePage.goto(
    new URL('/app/events/' + slug + '/settings/form/preview', page.url()).href,
  );
  await expect(outsidePage.getByLabel('E-Mail-Adresse')).toBeVisible();
  await expect(
    outsidePage.getByRole('heading', {
      name: 'Formular-Vorschau Rallye',
      exact: true,
    }),
  ).toHaveCount(0);
  await outsider.close();
  await page.setViewportSize({ width: 1440, height: 900 });
  const settings = '/app/events/' + slug + '/settings/registration';
  const previewUrl = '/app/events/' + slug + '/settings/form/preview';
  await page.goto(settings);
  const button = page.getByRole('link', {
    name: 'Formular-Vorschau',
    exact: true,
  });
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('href', previewUrl);
  await expect(
    page.getByRole('link', { name: 'Formular öffnen', exact: true }),
  ).toHaveCount(0);
  const shots = process.env.F430_SCREENSHOTS;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button).toBeVisible();
  const description = page.getByText(
    'Festlegen, welche Angaben Teilnehmende machen. Die Vorschau zeigt jede Änderung sofort.',
  );
  const [actionBox, textBox] = await Promise.all([
    button.boundingBox(),
    description.boundingBox(),
  ]);
  expect(actionBox!.y).toBeGreaterThanOrEqual(textBox!.y + textBox!.height);
  const [preview] = await Promise.all([
    page.waitForEvent('popup'),
    button.click(),
  ]);
  const mutations: string[] = [];
  const publicRegistrationCalls: string[] = [];
  let classesSeen = false;
  preview.on('request', (req) => {
    if (req.url().includes('/public/') && req.url().includes('/registration/'))
      publicRegistrationCalls.push(req.url());
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()))
      mutations.push(req.method() + ' ' + req.url());
  });
  await preview.setViewportSize({ width: 1200, height: 900 });
  await preview.goto(previewUrl);
  await expect(
    preview.getByText('Vorschau – nichts wird gespeichert oder versendet', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    preview.getByRole('heading', {
      name: 'Formular-Vorschau Rallye',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    preview.getByText('Willkommen zur echten Formular-Vorschau.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    preview.getByRole('button', { name: 'Zwischenspeichern', exact: true }),
  ).toHaveCount(0);
  await preview.setViewportSize({ width: 390, height: 844 });
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await preview.screenshot({
      path: shots + '/preview-mobile.jpg',
      type: 'jpeg',
      quality: 78,
    });
  }
  for (let i = 0; i < 10; i++) {
    const next = preview.locator('button[type="submit"]');
    await expect(preview.locator('.registration-draft-action')).toHaveCount(0);
    await expect(
      preview.locator('.registration-actions button[type="submit"]'),
    ).toHaveCount(1);
    const buttons = await preview.locator('.registration-actions button').all();
    const boxes = await Promise.all(
      buttons.map((button) => button.boundingBox()),
    );
    for (const box of boxes) {
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
      expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    }
    if (boxes.length === 2)
      expect(
        boxes[1]!.x - (boxes[0]!.x + boxes[0]!.width),
      ).toBeGreaterThanOrEqual(8);
    expect(
      await preview.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    if (await next.isDisabled()) break;
    await next.click();
    if (
      await preview
        .getByRole('option', {
          name: 'Vorschau Tourenwagen (P430)',
          exact: true,
        })
        .count()
    )
      classesSeen = true;
    const number = preview.getByLabel('Wunsch-Startnummer', { exact: true });
    if (await number.isVisible()) await number.fill('430');
    const upload = preview.locator('input[type="file"]');
    if (await upload.count()) await expect(upload).toBeDisabled();
  }
  await expect(preview.locator('button[type="submit"]')).toBeDisabled();
  await preview.getByRole('button', { name: 'English', exact: true }).click();
  await expect(
    preview.getByText('Preview – nothing is saved or sent', { exact: true }),
  ).toBeVisible();
  expect(mutations).toEqual([]);
  expect(publicRegistrationCalls).toEqual([]);
  expect(classesSeen).toBe(true);
});
