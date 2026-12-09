import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

test.use({
  launchOptions: { args: ['--disable-gpu', '--renderer-process-limit=1'] },
});

for (const width of [1440, 1024, 390]) {
  test(`overview answers where we stand, what is to do, how it runs at ${width}px`, async ({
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
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await signInAsAdmin(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen' }),
      ).toBeVisible({ timeout: 60_000 });
      await page
        .getByRole('combobox', { name: 'Veranstaltung' })
        .selectOption({ label: 'Historischer Bergpreis 2027' });
      await page
        .getByRole('button', { name: 'Übersicht', exact: true })
        .click();

      // 1. Wo stehen wir: the phase bar, one current phase, the next milestone.
      const phases = page.getByRole('list', {
        name: 'Phasen der Veranstaltung',
      });
      await expect(phases).toBeVisible({ timeout: 60_000 });
      await expect(phases.getByRole('listitem')).toHaveCount(6);
      await expect(phases.locator('[aria-current="step"]')).toHaveText(
        'Nennung offen',
      );
      await expect(page.getByText(/^Nennschluss in \d+ Tagen$/)).toBeVisible();

      // 2. Was ist heute zu tun: exactly one list, grouped, at most five per kind.
      const basket = page.getByRole('region', {
        name: 'Heute zu tun',
        exact: true,
      });
      await expect(basket).toBeVisible();
      await expect(basket.locator('.nb-workbasket-task').first()).toBeVisible({
        timeout: 60_000,
      });
      for (const group of await basket.locator('section[aria-label]').all())
        expect(
          await group.locator('.nb-workbasket-task').count(),
        ).toBeLessThanOrEqual(5);
      await expect(page.getByRole('region', { name: 'Warnungen' })).toHaveCount(
        0,
      );

      // 3. Wie läuft es: the figures of the phase, then the classes with the statuses inside.
      const figures = page.getByRole('region', { name: 'Wie läuft es?' });
      await expect(figures).toBeVisible();
      await expect(
        figures
          .getByRole('term')
          .filter({ hasText: /^Unterlagen vollständig$/ }),
      ).toBeVisible();
      await expect(
        figures.getByRole('img', { name: /^Nennungseingang:/ }),
      ).toBeVisible();
      const classes = page.getByRole('region', {
        name: 'Klassenbelegung',
        exact: true,
      });
      await expect(classes).toBeVisible();
      await expect(
        classes.getByRole('list', { name: 'Nennungen je Status' }),
      ).toBeVisible();
      // Every class row opens its entries; the demo classes have no limit, so no meter is drawn.
      await expect(
        classes.getByRole('button', { name: /: Nennungen öffnen$/ }).first(),
      ).toBeVisible();

      // The order is the answer: phase, tasks, figures, classes.
      const tops = await Promise.all(
        [phases, basket, figures, classes].map((locator) =>
          locator.evaluate((element) => element.getBoundingClientRect().top),
        ),
      );
      expect([...tops].sort((a, b) => a - b)).toEqual(tops);

      // No horizontal scrolling at any width.
      const measured = await page.evaluate(() => ({
        innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      expect(measured.innerWidth).toBe(width);
      expect(measured.documentWidth).toBeLessThanOrEqual(width);

      const evidence = process.env.OVERVIEW_EVIDENCE;
      if (evidence) {
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({
          path: `${evidence}/overview-${width}.png`,
          fullPage: true,
        });
      }

      // A figure jumps into the matching filtered list.
      await figures
        .getByRole('button', { name: 'Nennungen mit offenen Zahlungen öffnen' })
        .click();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen' }),
      ).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
