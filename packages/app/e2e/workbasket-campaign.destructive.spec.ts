import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

test.use({
  launchOptions: {
    args: ['--disable-gpu', '--renderer-process-limit=1'],
  },
});

// Confirms a campaign against shared demo entries; run after read-only specs.
for (const width of [1440]) {
  test(`workbasket campaign sends and reports at ${width}px`, async ({
    browser,
  }) => {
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
      await expect(basket.locator('.nb-workbasket-task').first()).toBeVisible({
        timeout: 60_000,
      });
      const evidence = process.env.WORKBASKET_EVIDENCE;
      // The earlier destructive deletion may resolve the demo duplicate. This
      // campaign concerns missing documents, so pin the rule instead of list order.
      const firstTask = basket
        .getByRole('region', { name: 'Unterlagen prüfen' })
        .locator('.nb-workbasket-task')
        .filter({ hasText: 'Fehlende Unterlagen' })
        // Other document specs resolve individual requirements. Pin the task
        // whose exact two-document summary this assertion exercises.
        .filter({ hasText: /Fahrerlizenz, Fahrzeugschein fehlen/ })
        .first();
      await expect(firstTask).toBeVisible();
      await expect(
        firstTask.locator('.nb-workbasket-identity strong'),
      ).not.toBeEmpty();
      // The detail cell now leads with the rule label (rows of one group can
      // carry different rules), so the sentence is no longer the whole text.
      await expect(firstTask.locator('.nb-workbasket-rule')).toHaveText(
        'Fehlende Unterlagen',
      );
      await expect(firstTask.locator('.nb-workbasket-detail')).toContainText(
        /Fahrerlizenz, Fahrzeugschein fehlen seit \d+ Tagen\.$/,
      );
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
      if (width === 1440) {
        await basket
          .getByRole('button', { name: /^Unterlagen anfordern \(\d+\)$/ })
          .click();
        await dialog.getByRole('button', { name: /^Jetzt an/ }).click();
        await expect(
          dialog.getByRole('heading', { name: 'Versandergebnis', exact: true }),
        ).toBeVisible();
        expect(campaigns).toHaveLength(1);
        await expect(
          dialog.getByRole('group', { name: 'Versand je Empfänger' }),
        ).toBeVisible();
        await dialog
          .getByRole('button', { name: 'Versandstatus aktualisieren' })
          .click();
        if (evidence)
          await page.screenshot({ path: `${evidence}/result-${width}.png` });
        await page.keyboard.press('Escape');
        await expect(dialog).not.toBeVisible();
      }
      expect(errors).toEqual([]);
      expect(responses).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
