import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEventOnPhone, openTab } from './support/phone.js';

// #485: tab changes on the phone (390 px, touch) must not shift the layout or remount the shell.
// CLS is measured per change with the layout-shift observer (a tap starts the change, so
// `hadRecentInput` must not hide it); before the fix the overview shifted 0.41; the bound guards against regressions.
// The shell node must stay.
const limit = Number(process.env.NENNBOX_CLS_LIMIT ?? 0.2);

test('phone tab changes keep the shell mounted and the layout still', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  // NENNBOX_CPU_THROTTLE=4 slows the CPU like a CI runner does; the limit stays the same.
  const throttle = Number(process.env.NENNBOX_CPU_THROTTLE ?? 1);
  if (throttle > 1)
    await (
      await context.newCDPSession(page)
    ).send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await signInAsAdmin(page);
  await chooseEventOnPhone(page, 'Historischer Bergpreis 2027');
  // Let the list of the chosen event settle: its reload is not a tab change.
  await expect(page.locator('.nb-mrow').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        w.__cls += (entry as PerformanceEntry & { value: number }).value;
    }).observe({ type: 'layout-shift' });
    (
      document.querySelector('.nb-admin-workspace') as unknown as {
        __shell: boolean;
      }
    ).__shell = true;
  });
  const results: Record<string, number> = {};
  const titleY: Record<string, number> = {};
  const order = [
    'Übersicht',
    'Nennungen',
    'Zahlungen',
    'Nachrichten',
    'Nennungen',
  ];
  for (const [index, name] of order.entries()) {
    await page.evaluate(() => {
      (window as unknown as { __cls: number }).__cls = 0;
    });
    await openTab(page, name);
    await page.waitForTimeout(1500);
    const cls = await page.evaluate(
      () => (window as unknown as { __cls: number }).__cls,
    );
    results[`${index}:${name}`] = Math.round(cls * 10000) / 10000;
    // The title stands in the same place on every main tab (no kicker above it).
    titleY[`${index}:${name}`] = Math.round(
      (await page.locator('#admin-page-title').boundingBox())?.y ?? -1,
    );
    expect(
      await page.evaluate(
        () =>
          !!(
            document.querySelector('.nb-admin-workspace') as unknown as {
              __shell?: boolean;
            }
          )?.__shell,
      ),
      `shell remounted on ${name}`,
    ).toBe(true);
  }
  console.log(
    `CLS ${JSON.stringify(results)} titleY ${JSON.stringify(titleY)}`,
  );
  expect(new Set(Object.values(titleY)).size, 'title Y per tab').toBe(1);
  for (const [name, value] of Object.entries(results))
    expect(value, `CLS ${name}`).toBeLessThanOrEqual(limit);
  await context.close();
});
