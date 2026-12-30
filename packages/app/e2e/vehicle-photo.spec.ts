import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

// Synthetic photo only; shared seeded rows and participant addresses remain untouched.
const photo =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600"><rect width="960" height="600" fill="#e4eae3"/><path d="M90 430v-100l150-35 95-130h250l130 130 155 35v100Z" fill="#193b30"/><circle cx="260" cy="430" r="65"/><circle cx="700" cy="430" r="65"/></svg>',
  );

for (const width of [1440, 390]) {
  test('vehicle photo lightbox at ' + width + 'px', async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    await page.route('**/admin/entries**', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      const addPhoto = (value: unknown): void => {
        if (!value || typeof value !== 'object') return;
        const row = value as Record<string, unknown>;
        if (row.adminDetails && typeof row.adminDetails === 'object') {
          const detail = row.adminDetails as {
            vehicle?: { imageUrl?: string };
          };
          if (detail.vehicle) detail.vehicle.imageUrl = photo;
        }
        for (const child of Object.values(row))
          if (typeof child === 'object') addPhoto(child);
      };
      addPhoto(body);
      await route.fulfill({ response, json: body });
    });
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    const row = page
      .locator(width === 390 ? '.nb-mrow' : '.nb-entry-list-row')
      .first();
    await expect(row).toBeVisible();
    if (width !== 390) {
      await row.locator('[data-entry-action]').click();
      const preview = page.locator('.nb-preview-panel');
      await expect(preview).toBeVisible();
      const photoButton = preview.getByRole('button', {
        name: /Bild vergrößern/,
      });
      await photoButton.click();
      const modal = page.locator('.nb-image-lightbox');
      await expect(modal).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      await expect(photoButton).toBeFocused();
      await expect(preview).toBeVisible();
      await preview
        .getByRole('button', { name: 'Nennung öffnen', exact: true })
        .click();
    } else await row.locator('[data-entry-action]').click();
    const detail = page.locator('.nb-entry-page');
    await expect(detail).toBeVisible();
    await expect(
      detail.getByText('Fahrzeugbild · Upload des Teilnehmers'),
    ).toHaveCount(0);
    const headerPhoto = detail
      .locator('.nb-media-detail')
      .getByRole('button', { name: /Bild vergrößern/ });
    await headerPhoto.click();
    const modal = page.locator('.nb-image-lightbox');
    const close = modal.getByRole('button', { name: 'Schließen', exact: true });
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
    await expect(modal.locator('img')).toHaveCSS('object-fit', 'contain');
    await modal.locator('img').click();
    await expect(modal).toBeVisible();
    if (width === 390) {
      const box = await modal.boundingBox();
      expect(box?.width).toBe(width);
      expect(box?.height).toBe(900);
      const dir = process.env.F445_SHOTS;
      if (dir) {
        mkdirSync(dir, { recursive: true });
        await page.screenshot({
          path: dir + '/mobile-lightbox.jpg',
          type: 'jpeg',
          quality: 80,
        });
      }
    }
    await close.click();
    await expect(headerPhoto).toBeFocused();
    const sectionPhoto = detail
      .locator('.nb-media-detail')
      .getByRole('button', { name: /Bild vergrößern/ });
    await sectionPhoto.click();
    await modal.click({ position: { x: 8, y: 8 } });
    await expect(modal).toHaveCount(0);
    await expect(sectionPhoto).toBeFocused();
    if (width === 1440 && process.env.F445_SHOTS) {
      // Evidence is capped at 1200 px, without changing production CSS.
      await page.setViewportSize({ width: 1200, height: 900 });
      mkdirSync(process.env.F445_SHOTS, { recursive: true });
      await page.screenshot({
        path: process.env.F445_SHOTS + '/detail-photo.jpg',
        type: 'jpeg',
        quality: 80,
      });
    }
    await context.close();
  });
}
