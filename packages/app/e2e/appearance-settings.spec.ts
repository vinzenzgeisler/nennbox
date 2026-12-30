import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders } from './support/admin-session.js';
import { appearanceAdmin } from './support/appearance-admin.js';

test('appearance settings persist colours, update both previews and link from form settings', async ({
  browser,
  page: bootstrap,
}) => {
  test.setTimeout(180_000);
  const { context, page } = await appearanceAdmin(browser, bootstrap);
  const slug = 'appearance-' + Date.now();
  const created = await page.request.post('/admin/events', {
    headers: await adminApiHeaders(context),
    data: {
      slug,
      name: 'Erscheinungsbild · Bergpreis',
      startsOn: '2027-06-01',
      endsOn: '2027-06-02',
    },
  });
  expect(created.status()).toBe(201);
  const shots = process.env.APPEARANCE_SHOTS;
  const capture = async (name: string) => {
    if (shots) {
      mkdirSync(shots, { recursive: true });
      await page.screenshot({
        path: shots + '/' + name + '.png',
        fullPage: true,
      });
    }
  };
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto('/app/events/' + slug + '/settings/appearance');
    await expect(
      page.getByRole('heading', { name: 'Erscheinungsbild', exact: true }),
    ).toBeVisible();
    const primary = page.getByLabel('Primärfarbe', { exact: true });
    const original = await primary.inputValue();
    const preview = page.locator('.nb-brand-preview').first();
    await primary.fill('#663399');
    await expect(preview).toHaveCSS('--brand-primary', '#663399');
    await expect(page.locator('.nb-brand-preview').last()).toHaveCSS(
      '--brand-primary',
      '#663399',
    );
    await capture('appearance-desktop');
    await page
      .getByRole('button', { name: 'Änderungen speichern', exact: true })
      .click();
    await expect(
      page.getByText('Erscheinungsbild gespeichert.', { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(primary).toHaveValue('#663399');
    await page.setViewportSize({ width: 390, height: 900 });
    await page
      .getByRole('combobox', { name: 'Live-Vorschau', exact: true })
      .selectOption('mobile');
    await expect(preview).toHaveAttribute('data-mobile', 'true');
    await capture('appearance-mobile');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/app/events/' + slug + '/settings/registration');
    const link = page.getByRole('button', {
      name: 'Erscheinungsbild bearbeiten →',
      exact: true,
    });
    await expect(link).toBeVisible();
    await capture('appearance-form-link');
    await link.click();
    await expect(page).toHaveURL(new RegExp('/settings/appearance$'));
    await expect(primary).toHaveValue('#663399');
    await primary.fill(original);
    await page
      .getByRole('button', { name: 'Änderungen speichern', exact: true })
      .click();
    await expect(
      page.getByText('Erscheinungsbild gespeichert.', { exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
