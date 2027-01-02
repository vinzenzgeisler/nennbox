import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { appearanceAdmin } from './support/appearance-admin.js';
import { adminApiHeaders } from './support/admin-session.js';

// Own invited administrator and event; no shared participant or event mutations.
test('real registration preview selects only offered, usable event languages', async ({
  browser,
  page: bootstrap,
}) => {
  test.setTimeout(120_000);
  const { page, context } = await appearanceAdmin(browser, bootstrap);
  try {
    const headers = await adminApiHeaders(context);
    const slug = 'offered-languages-' + randomUUID().slice(0, 8);
    const created = await page.request.post('/admin/events', {
      headers,
      data: {
        slug,
        name: 'Offered Languages Rally',
        startsOn: '2030-06-01',
        endsOn: '2030-06-02',
        languages: ['en'],
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const event = (await created.json()) as { id: string };
    const preview = '/app/events/' + slug + '/settings/form/preview';
    const patch = async (languages: string[]) => {
      const response = await page.request.patch('/admin/events/' + event.id, {
        headers,
        data: { languages },
      });
      expect(response.status(), await response.text()).toBe(200);
      await page.goto(preview);
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(preview);
    const choices = page.locator('.registration-language button');
    await expect(choices).toHaveText(['EN']);
    await expect(
      page.getByRole('button', { name: 'English', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByText('Preview – nothing is saved or sent', { exact: true }),
    ).toBeVisible();
    await patch(['de']);
    await expect(choices).toHaveText(['DE']);
    await expect(
      page.getByText('Vorschau – nichts wird gespeichert oder versendet', {
        exact: true,
      }),
    ).toBeVisible();
    await patch(['de', 'en', 'cs', 'pl']);
    await expect(choices).toHaveText(['DE', 'EN']);
    await page.locator('button[type="submit"]').click();
    await page.getByLabel('Vorname', { exact: true }).fill('Alice');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.getByLabel('First name', { exact: true })).toHaveValue(
      'Alice',
    );
    await expect(
      page.getByRole('button', { name: 'English', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    if (process.env.DESIGN_VERIFICATION_DIR) {
      await mkdir(process.env.DESIGN_VERIFICATION_DIR, { recursive: true });
      await page.screenshot({
        path:
          process.env.DESIGN_VERIFICATION_DIR +
          '/registration-languages-390.png',
      });
    }
    await patch(['cs', 'pl']);
    await expect(
      page.getByRole('heading', {
        name: 'Formular nicht verfügbar',
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    await expect(choices).toHaveCount(0);
  } finally {
    await context.close();
  }
});
