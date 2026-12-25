import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

test.use({
  launchOptions: {
    args: ['--disable-gpu', '--renderer-process-limit=1'],
  },
});

for (const width of [1440, 1024, 390]) {
  test(`workbasket is usable at ${width}px`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    const responses: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400)
        responses.push(
          `${response.status()} ${new URL(response.url()).pathname}`,
        );
    });
    try {
      await signInAsAdmin(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen' }),
      ).toBeVisible({ timeout: 60_000 });
      await chooseEvent(page, 'Historischer Bergpreis 2027');
      await page
        .getByRole('button', { name: 'Übersicht', exact: true })
        .click();
      const basket = page.getByRole('region', {
        name: 'Heute zu tun',
        exact: true,
      });
      await expect(basket).toBeVisible();
      // One list, grouped by kind of work; the rule only shows as a label on each row.
      await expect(
        basket
          .locator(width === 390 ? '.nb-mrow' : '.nb-workbasket-task')
          .first(),
      ).toBeVisible({
        timeout: 60_000,
      });
      await expect(
        basket.getByRole('region', { name: 'Unterlagen prüfen' }),
      ).toBeVisible();
      if (width === 390) {
        const firstTask = basket.locator('.nb-mrow').first();
        await expect(firstTask.locator('strong')).not.toBeEmpty();
        await expect(firstTask).toContainText('Mögliche Doppelnennung');
        await expect(firstTask.getByRole('button')).toHaveCount(1);
      } else {
        const firstTask = basket.locator('.nb-workbasket-task').first();
        await expect(
          firstTask.locator('.nb-workbasket-identity strong'),
        ).not.toBeEmpty();
        await expect(
          firstTask.locator('.nb-workbasket-meta').first(),
        ).not.toBeEmpty();
        await expect(firstTask.locator('.nb-workbasket-detail')).toContainText(
          'Doppelt mit Nennung',
        );
        await expect(
          firstTask.getByRole('button', { name: /Nennung .* öffnen/ }),
        ).toHaveCount(2);
      }
      await expect(
        basket.getByRole('navigation', { name: 'Aufgaben nach Regel filtern' }),
      ).toHaveCount(0);
      const measurements = await page.evaluate(() => ({
        innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        touch: navigator.maxTouchPoints,
      }));
      expect(measurements.innerWidth).toBe(width);
      expect(measurements.documentWidth).toBeLessThanOrEqual(width);
      const evidence = process.env.WORKBASKET_EVIDENCE;
      if (evidence) {
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({
          path: `${evidence}/overview-${width}.png`,
          fullPage: true,
        });
        writeFileSync(
          `${evidence}/metrics-${width}.json`,
          JSON.stringify(measurements, null, 2),
        );
      }
      const campaigns: string[] = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().endsWith('/campaigns'))
          campaigns.push(request.url());
      });
      await basket
        .getByRole('button', { name: /^Unterlagen anfordern \(\d+\)$/ })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole('textbox', { name: 'Betreff' })
        .fill(`Arbeitskorb-Smoke ${width}`);
      await expect(
        dialog.getByRole('button', { name: /^Jetzt an/ }),
      ).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Vorschau erstellen' }).click();
      await expect(
        dialog.getByRole('heading', { name: /Verbindliche Empfängervorschau/ }),
      ).toBeVisible();
      expect(campaigns).toEqual([]);
      expect(
        await dialog.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      if (evidence)
        await page.screenshot({ path: `${evidence}/reminder-${width}.png` });
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      const open = basket
        .getByRole('button', { name: /^Nennung .+ öffnen$/ })
        .first();
      await open.focus();
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('region', { name: 'Nennung im Detail', exact: true }),
      ).toBeVisible();
      if (evidence)
        await page.screenshot({
          path: `${evidence}/detail-${width}.png`,
          fullPage: true,
        });
      const detailWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(detailWidth).toBeLessThanOrEqual(width);
      const overview = page
        .getByRole('region', { name: 'Nennung im Detail', exact: true })
        .getByRole('tabpanel', { name: 'Übersicht', exact: true });
      if (width === 390) {
        await expect(overview).toContainText('Mögliche Doppelnennung');
      } else {
        // Desktop consolidates duplicate warnings into one actionable missing row.
        const duplicate = overview
          .getByRole('region', { name: 'Was fehlt', exact: true })
          .getByRole('button', { name: /^Mögliche Doppelnennung · Nr\. / });
        await expect(duplicate).toHaveCount(1);
        await expect(duplicate).toBeVisible();
        await expect(duplicate).toBeEnabled();
      }
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('region', { name: 'Nennung im Detail', exact: true }),
      ).not.toBeVisible();
      // Closing a task returns to Übersicht, its origin. Open the list explicitly:
      // the floating navigation replaces the old persistent list beneath the detail.
      if (width === 390)
        await page
          .getByRole('navigation', { name: 'Hauptnavigation' })
          .getByRole('button', { name: 'Nennungen', exact: true })
          .click();
      // The phone list (#292) filters in a bottom sheet and shows removable chips.
      const phone = width === 390;
      const filter = phone
        ? page.getByRole('dialog', { name: 'Filter und Sortierung' })
        : page;
      // Once a filter is active the button also says how many.
      const openFilter = () =>
        page
          .getByRole('button', {
            name: phone ? /^Filter und Sortierung/ : 'Filter',
            exact: !phone,
          })
          .click();
      await openFilter();
      const warnings = filter.getByRole('combobox', {
        name: 'Warnungen auf dieser Seite',
      });
      await expect(warnings).toBeEnabled();
      await warnings.selectOption('with');
      if (phone)
        await filter.getByRole('button', { name: /anzeigen$/ }).click();
      await expect(
        page.getByRole('button', { name: 'Warnungsfilter entfernen' }),
      ).toContainText('Mit Warnungen');
      await expect(
        page.locator(phone ? '.nb-mrow' : '.nb-entry-list-row').first(),
      ).toBeVisible();
      if (evidence)
        await page.screenshot({ path: `${evidence}/list-${width}.png` });
      if (phone) await openFilter();
      await warnings.selectOption('without');
      await warnings.selectOption('all');
      if (phone)
        await filter.getByRole('button', { name: /anzeigen$/ }).click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect(errors).toEqual([]);
      expect(responses).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
