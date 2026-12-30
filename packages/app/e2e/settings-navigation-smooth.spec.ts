import { expect, test, type Page } from '@playwright/test';
import { newAdminContext, signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry } from './support/settings.js';

/**
 * Switching settings pages must not make the layout jump (#456): the menu keeps its place,
 * the content column keeps its height while the next editor loads, and a switch is quick.
 * Read-only: signs in with the shared admin session and changes no data.
 */
const pages = [
  { id: 'registration', heading: 'Formular', submenu: true },
  { id: 'print', heading: 'Druckeinstellungen', submenu: false },
  {
    id: 'appearance',
    heading: 'Erscheinungsbild',
    submenu: false,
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
  },
  { id: 'registration', heading: 'Formular', submenu: true },
  { id: 'print', heading: 'Druckeinstellungen', submenu: false },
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

type Probe = { cls: number; rects: number[][] };
const readProbe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __probe: Probe }).__probe);

/** Late sections (consents, status checks) can still arrive after the heading: wait until nothing shifts. */
async function settle(page: Page) {
  let previous = -1;
  await expect(async () => {
    const { cls } = await readProbe(page);
    const quiet = cls === previous;
    previous = cls;
    expect(quiet).toBe(true);
    await page.waitForTimeout(350);
  }).toPass({ timeout: 10_000, intervals: [350] });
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
    await settle(page);
    const probe = await readProbe(page);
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
    expect(probe.cls, `${label}: layout shift`).toBeLessThan(CLS_BUDGET);
    expect(elapsed, `${label}: switch time`).toBeLessThan(SWITCH_BUDGET_MS);
    previousSubmenu = target.submenu;
  }
});

test('settings › phone page switches and the way back do not shift the layout', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await newAdminContext(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app');
  await openProfileEntry(page, 'Einstellungen');
  const search = page.getByLabel('Einstellungen durchsuchen', { exact: true });
  await expect(search).toBeVisible();
  const row = (title: string) =>
    page.getByRole('button').filter({
      has: page.getByText(title, { exact: true }).and(page.locator('strong')),
    });
  const phonePages = [
    ['Formular', 'Formular'],
    ['Druck', 'Druckeinstellungen'],
    ['Erscheinungsbild', 'Erscheinungsbild'],
    ['Zahlungsarten', 'Zahlungsarten für diese Veranstaltung'],
    ['Formular', 'Formular'],
  ] as const;
  // Warm-up: the first visit of each page compiles it on the dev server.
  for (const [title, heading] of phonePages) {
    await row(title).click();
    await expect(
      page.getByRole('heading', { name: heading, exact: true }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Zurück zu Einstellungen' }).click();
    await expect(search).toBeVisible();
  }
  await startProbe(page);
  for (const [title, heading] of phonePages) {
    await settle(page);
    await resetProbe(page);
    await row(title).click();
    await expect(
      page.getByRole('heading', { name: heading, exact: true }).first(),
    ).toBeVisible();
    await settle(page);
    expect((await readProbe(page)).cls, `${title}: layout shift`).toBeLessThan(
      CLS_BUDGET,
    );
    await resetProbe(page);
    await page.getByRole('button', { name: 'Zurück zu Einstellungen' }).click();
    await expect(search).toBeVisible();
    await settle(page);
    expect(
      (await readProbe(page)).cls,
      `back from ${title}: layout shift`,
    ).toBeLessThan(CLS_BUDGET);
  }
  await context.close();
});

test('settings › the menu sits at the same x on every settings page', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await openProfileEntry(page, 'Einstellungen');
  const nav = page.locator('nav.nb-app-settings-nav');
  await expect(nav).toBeVisible();
  const lefts: Record<string, number> = {};
  // Eckdaten brings its own layout, the others share the account layout (#456).
  for (const id of ['setup', 'registration', 'print', 'setup', 'workflow']) {
    await nav.locator(`a[data-item="${id}"]`).first().click();
    let previous = Number.NaN;
    await expect(async () => {
      const x = (await nav.boundingBox())?.x ?? Number.NaN;
      const steady = x === previous;
      previous = x;
      expect(steady).toBe(true);
      lefts[id] = x;
      await page.waitForTimeout(350);
    }).toPass({ timeout: 10_000, intervals: [350] });
  }
  const values = Object.values(lefts);
  expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1);
});
