import { expect, test } from '@playwright/test';
import type { EntryResponse } from '@nennbox/contracts';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

// Read-only seeded data; no participant login, mail cooldown or shared-row mutation.
for (const width of [1440, 390]) {
  test(
    'co-driver card and empty state at ' + width + 'px',
    async ({ page, request }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await signInAsAdmin(page);
      const base = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
      const headers = await adminApiHeaders(page.context());
      const eventsResponse = await request.get(base + '/admin/events', {
        headers,
      });
      expect(eventsResponse.ok()).toBe(true);
      const events = (await eventsResponse.json()) as Array<{
        id: string;
        slug: string;
        name: string;
      }>;
      const event = events.find(
        (item) => item.name === 'Historischer Bergpreis 2027',
      )!;
      expect(event).toBeTruthy();
      const response = await request.get(
        base + '/admin/entries?eventId=' + event.id + '&pageSize=100',
        { headers },
      );
      expect(response.ok()).toBe(true);
      const { items } = (await response.json()) as { items: EntryResponse[] };
      const withPassenger = items.find(
        (item) => item.adminDetails?.driver.name === 'Karel Svoboda',
      )!;
      const withoutPassenger = items.find(
        (item) => item.adminDetails?.driver.name === 'Paul Hagedorn',
      )!;
      expect(withPassenger).toBeTruthy();
      expect(withoutPassenger).toBeTruthy();
      const open = async (id: string) => {
        await page.goto('/app/events/' + event.slug + '/entries/' + id);
        await expect(page.locator('.nb-entry-page')).toBeVisible();
      };
      await open(withPassenger.id);
      const card = page.getByRole('region', { name: 'Beifahrer', exact: true });
      await expect(card).toHaveClass(/nb-app-section-card/);
      await expect(card).toContainText('Katrin Keller');
      await expect(card.locator('.nb-app-pill')).toHaveText(
        'Daten vollständig',
      );
      await expect(card.locator('time')).toHaveAttribute(
        'datetime',
        /2026-10-22/,
      );
      await expect(card.locator('.nb-status')).toHaveCount(0);
      const driver = page.getByRole('region', { name: 'Fahrer', exact: true });
      await expect(driver).toHaveClass(/nb-app-section-card/);
      expect(
        await card.evaluate(
          (element) => getComputedStyle(element).borderTopWidth,
        ),
      ).toBe('1px');
      expect(
        await card.evaluate((element) => getComputedStyle(element).padding),
      ).toBe(
        await driver.evaluate((element) => getComputedStyle(element).padding),
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect(
        await card
          .locator('.nb-field-item')
          .first()
          .evaluate((element) => getComputedStyle(element).gridTemplateColumns),
      ).toBe(
        await driver
          .locator('.nb-field-item')
          .first()
          .evaluate((element) => getComputedStyle(element).gridTemplateColumns),
      );
      await driver
        .getByRole('button', { name: 'Bearbeiten', exact: true })
        .click();
      await expect(driver.getByLabel('Vorname', { exact: true })).toBeVisible();
      await driver
        .getByRole('button', { name: 'Abbrechen', exact: true })
        .click();
      const dir = process.env.PASSENGER_CARD_EVIDENCE;
      if (dir) {
        mkdirSync(dir, { recursive: true });
        await driver.screenshot({ path: dir + '/driver-' + width + '.png' });
        await card.screenshot({ path: dir + '/card-' + width + '.png' });
      }
      await open(withoutPassenger.id);
      const empty = page.getByRole('region', {
        name: 'Beifahrer',
        exact: true,
      });
      await expect(empty).toHaveClass(/nb-app-section-card/);
      await expect(empty).toContainText('Kein Beifahrer angegeben.');
      await expect(empty.locator('dl')).toHaveCount(0);
      if (dir)
        await empty.screenshot({ path: dir + '/empty-' + width + '.png' });
    },
  );
}
