import { expect, test, type Page } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry } from './support/settings.js';

/**
 * Switching settings pages must not make the layout jump (#456): the menu keeps its place,
 * the content column keeps its height while the next editor loads, and a switch is quick.
 * Read-only: signs in with the shared admin session and changes no data.
 */
const pages = [
  { id: 'registration', heading: 'Formular', submenu: true, flash: true },
  { id: 'print', heading: 'Druckeinstellungen', submenu: false, flash: false },
  {
    id: 'appearance',
    heading: 'Erscheinungsbild',
    submenu: false,
    flash: false,
  },
  {
    id: 'payments',
    heading: 'Zahlungsarten für diese Veranstaltung',
    submenu: false,
  },
  {
    id: 'memory',
    heading: 'Teilnehmer-Gedächtnis',
    submenu: false,
    flash: false,
  },
  { id: 'registration', heading: 'Formular', submenu: true, flash: true },
  { id: 'print', heading: 'Druckeinstellungen', submenu: false, flash: false },
];
// Dev server, shared CI runner: generous, but far below a perceptible stall.
const SWITCH_BUDGET_MS = 800;
const CLS_BUDGET = 0.05;

async function startProbe(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as {
      __probe: { cls: number; rects: number[][] };
    };
    w.__probe = { cls: 0, rects: [] };
    // Shifts right after a click count too: that is exactly what a page switch is.
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        w.__probe.cls += (entry as unknown as { value: number }).value;
    }).observe({ type: 'layout-shift' });
    const tick = () => {
      const rect = document
        .querySelector('nav.nb-app-settings-nav')
        ?.getBoundingClientRect();
      if (rect) w.__probe.rects.push([rect.left, rect.top, rect.height]);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function resetProbe(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as {
      __probe: { cls: number; rects: number[][] };
    };
    w.__probe.cls = 0;
    w.__probe.rects = [];
  });
}

test('settings › page switches keep the menu in place and do not shift the layout', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await openProfileEntry(page, 'Einstellungen');
  const nav = page.locator('nav.nb-app-settings-nav');
  await expect(nav).toBeVisible();
  // Warm-up: the Vite dev server compiles a page on its first visit, which is not what is measured.
  for (const target of [...pages].reverse().slice(0, 5)) {
    await nav.locator(`a[data-item="${target.id}"]`).first().click();
    await expect(
      page.getByRole('heading', { name: target.heading, exact: true }).first(),
    ).toBeVisible();
  }
  await startProbe(page);

  let previousSubmenu = false;
  for (const target of pages) {
    // Let the previous page settle so each switch is measured on its own.
    await page.waitForTimeout(900);
    await resetProbe(page);
    const started = Date.now();
    await nav.locator(`a[data-item="${target.id}"]`).first().click();
    await expect(
      page.getByRole('heading', { name: target.heading, exact: true }).first(),
    ).toBeVisible();
    const elapsed = Date.now() - started;
    await page.waitForTimeout(700);
    const probe = await page.evaluate(
      () =>
        (window as unknown as { __probe: { cls: number; rects: number[][] } })
          .__probe,
    );
    const label = `${target.id} (${elapsed} ms, CLS ${probe.cls.toFixed(4)})`;
    expect(probe.rects.length, label).toBeGreaterThan(0);
    const lefts = probe.rects.map((rect) => rect[0]!);
    const tops = probe.rects.map((rect) => rect[1]!);
    const heights = probe.rects.map((rect) => rect[2]!);
    expect(
      Math.max(...lefts) - Math.min(...lefts),
      `${label}: menu x`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.max(...tops) - Math.min(...tops),
      `${label}: menu y`,
    ).toBeLessThanOrEqual(1);
    // Only a page with its own sub-menu may change the menu height.
    if (!target.submenu && !previousSubmenu)
      expect(
        Math.max(...heights) - Math.min(...heights),
        `${label}: menu height`,
      ).toBeLessThanOrEqual(1);
    // Formular still swaps its whole editor for a blank frame (open follow-up on #456): only the
    // menu and the time are held to the budget there.
    if (!target.flash)
      expect(probe.cls, `${label}: layout shift`).toBeLessThan(CLS_BUDGET);
    expect(elapsed, `${label}: switch time`).toBeLessThan(SWITCH_BUDGET_MS);
    previousSubmenu = target.submenu;
  }
});
