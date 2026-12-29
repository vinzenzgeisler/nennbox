import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent, openTab, sheetHistorySettled } from './support/phone.js';

type Metrics = {
  shifts: number;
  cls: number;
  removedPreviews: number;
  removedRows: number;
  pointerCancels: number;
  touches: number;
  longTasks: number;
  longestTask: number;
};
async function observe(page: Page) {
  await page.evaluate(() => {
    const host = window as unknown as { jank: Metrics; stopJank?: () => void };
    host.stopJank?.();
    const data: Metrics = {
      shifts: 0,
      cls: 0,
      removedPreviews: 0,
      removedRows: 0,
      pointerCancels: 0,
      touches: 0,
      longTasks: 0,
      longestTask: 0,
    };
    host.jank = data;
    const performance = new PerformanceObserver((list) => {
      for (const item of list.getEntries()) {
        if (item.entryType === 'longtask') {
          data.longTasks++;
          data.longestTask = Math.max(data.longestTask, item.duration);
        } else {
          const shift = item as PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          };
          data.shifts += shift.value;
          if (!shift.hadRecentInput) data.cls += shift.value;
        }
      }
    });
    performance.observe({ entryTypes: ['layout-shift', 'longtask'] });
    const mutation = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.removedNodes) {
          if (!(node instanceof Element)) continue;
          data.removedPreviews +=
            Number(node.matches('.nb-preview-panel')) +
            node.querySelectorAll('.nb-preview-panel').length;
          data.removedRows +=
            Number(node.matches('.nb-entry-list-row, .nb-mrow')) +
            node.querySelectorAll('.nb-entry-list-row, .nb-mrow').length;
        }
    });
    mutation.observe(document.body, { childList: true, subtree: true });
    const cancel = () => data.pointerCancels++;
    const touch = () => data.touches++;
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchstart', touch, { passive: true });
    host.stopJank = () => {
      performance.disconnect();
      mutation.disconnect();
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchstart', touch);
    };
  });
}
async function metrics(page: Page) {
  return page.evaluate(() => (window as unknown as { jank: Metrics }).jank);
}
async function touch(page: Page, dx: number, dy = 0, steps = 10) {
  const row = page.locator('.nb-mrow-main').first();
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });
  for (let step = 1; step <= steps; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * step) / steps, y: y + (dy * step) / steps }],
    });
    await page.waitForTimeout(20);
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}
async function entries(page: Page) {
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Nennungen', exact: true }),
  ).toBeVisible();
  await chooseEvent(page, 'Historischer Bergpreis 2027');
}

test('desktop preview stability measurement', async ({
  page,
  browserName,
}, info) => {
  test.skip(
    browserName !== 'chromium',
    'CDP performance trace requires Chromium',
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await entries(page);
  const rows = page.locator('.nb-entry-list-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().locator('[data-entry-action]').click();
  await expect(page.locator('.nb-preview-panel')).toBeVisible();
  // Deliberate observation windows also cover the delayed advisory responses.
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('desktop-1440.png') });
  await page.route(new RegExp('/admin/entries/[^/?]+$'), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  let requests = 0,
    warningRequests = 0;
  page.on('request', (request) => {
    if (new RegExp('/admin/entries/[^/?]+$').test(request.url())) requests++;
    if (request.url().endsWith('/workbasket')) warningRequests++;
  });
  await observe(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,blink.user_timing,loading',
    transferMode: 'ReturnAsStream',
  });
  const first = await rows.first().boundingBox();
  const preview = await page.locator('.nb-preview-panel').elementHandle();
  await rows.first().locator('[data-entry-action]').click();
  await page.waitForTimeout(750);
  const same = { requests, ...(await metrics(page)) };
  console.log('SAME ROW', JSON.stringify(same));
  expect(same.requests).toBe(0);
  expect(same.removedPreviews).toBe(0);
  expect(same.removedRows).toBe(0);
  expect(same.shifts).toBe(0);
  expect(await rows.first().boundingBox()).toEqual(first);
  expect(await preview!.evaluate((node) => node.isConnected)).toBe(true);

  await observe(page);
  requests = 0;
  await rows.nth(1).locator('[data-entry-action]').click();
  await page.waitForTimeout(750);
  const changed = { requests, ...(await metrics(page)) };
  console.log('CHANGED ROW', JSON.stringify(changed));
  expect(changed.requests).toBe(1);
  expect(changed.removedPreviews).toBe(0);
  expect(changed.removedRows).toBe(0);
  expect(changed.shifts).toBeLessThan(0.001);
  expect(await rows.first().boundingBox()).toEqual(first);
  expect(await preview!.evaluate((node) => node.isConnected)).toBe(true);
  expect(warningRequests).toBe(0);

  await observe(page);
  requests = 0;
  const rowCount = await rows.count();
  await rows.nth(2).locator('[data-entry-action]').dblclick({ delay: 100 });
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  await page.waitForTimeout(850);
  const double = { requests, ...(await metrics(page)) };
  console.log('DOUBLE CLICK', JSON.stringify(double));
  expect(double.requests).toBe(1);
  // One unmount is the intended switch to detail, not an intermediate blank split.
  expect(double.removedPreviews).toBe(1);
  expect(double.removedRows).toBe(rowCount);
  expect(double.shifts).toBeLessThan(0.001);

  const completed = new Promise<{ stream: string }>((resolve) =>
    cdp.once('Tracing.tracingComplete', resolve),
  );
  await cdp.send('Tracing.end');
  const { stream } = await completed;
  let trace = '';
  for (;;) {
    const chunk = await cdp.send('IO.read', { handle: stream });
    trace += chunk.data;
    if (chunk.eof) break;
  }
  await cdp.send('IO.close', { handle: stream });
  const tracePath = info.outputPath('performance-trace.json');
  await writeFile(tracePath, trace);
  await info.attach('performance-trace', {
    path: tracePath,
    contentType: 'application/json',
  });
  const metricsPath = info.outputPath('interaction-metrics.json');
  await writeFile(
    metricsPath,
    JSON.stringify({ same, changed, double }, null, 2),
  );
  await info.attach('interaction-metrics', {
    path: metricsPath,
    contentType: 'application/json',
  });

  await page.getByRole('button', { name: '‹ Nennungen' }).click();
  await expect(rows.nth(2)).toHaveClass(/is-selected/);
  requests = 0;
  await rows.nth(2).locator('[data-entry-action]').dblclick({ delay: 100 });
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  expect(requests).toBe(0);
});

test('phone native touch keeps horizontal actions separate from scroll', async ({
  browser,
  browserName,
}, info) => {
  test.skip(
    browserName !== 'chromium',
    'Native touch injection uses Chromium CDP',
  );
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await entries(page);
  await expect(page.locator('.nb-mrow').first()).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('phone-390.png') });
  const action = page.locator('.nb-mrow-swipe-action').first();
  await observe(page);
  await touch(page, -110);
  await expect(action).toHaveText('Mehr');
  const slow = await metrics(page);
  expect(slow.touches).toBe(1);
  expect(slow.pointerCancels).toBe(0);
  expect(slow.cls).toBe(0);
  // The next real tap must work immediately, not after a click-shield timeout.
  await action.tap();
  console.log(
    'PHONE ACTION',
    JSON.stringify(await page.getByRole('dialog').allTextContents()),
  );
  const sheet = page.getByRole('dialog', { name: /^Aktionen für/ });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Schließen', exact: true }).tap();
  await sheetHistorySettled(page);
  await observe(page);
  await touch(page, -110, 18, 3);
  await expect(action).toHaveText('Mehr');
  const fast = await metrics(page);
  expect(fast.pointerCancels).toBe(0);
  expect(fast.cls).toBe(0);
  await page.locator('.nb-mrow-main').first().press('Escape');
  await expect(action).toHaveCount(0);
  await observe(page);
  const scroll = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('*')].reduce(
        (sum, node) => sum + node.scrollTop,
        0,
      ),
    );
  const beforeScroll = await scroll();
  await touch(page, 8, -120);
  await expect(action).toHaveCount(0);
  await expect.poll(scroll).toBeGreaterThan(beforeScroll);
  const vertical = await metrics(page);
  expect(vertical.pointerCancels).toBeGreaterThan(0);
  await expect(page.locator('.nb-entry-page')).toHaveCount(0);
  console.log('PHONE TOUCH', JSON.stringify({ slow, fast, vertical }));
  await info.attach('touch-metrics', {
    body: JSON.stringify({ slow, fast, vertical }),
    contentType: 'application/json',
  });
  await context.close();
});

test('phone inline search dismisses without Fertig and keeps first-tap controls usable', async ({
  browser,
}, info) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await entries(page);
  const search = page.locator('.nb-number-search');
  const button = page.locator('.nb-float-search');
  await button.tap();
  await expect(search).toBeVisible();
  await expect(button).toBeVisible();
  await page.screenshot({ path: info.outputPath('phone-search-390.png') });
  await page.getByRole('heading', { name: 'Nennungen', exact: true }).tap();
  await expect(search).toHaveCount(0);
  await button.tap();
  await expect(search).toBeVisible();
  await button.tap();
  await expect(search).toHaveCount(0);
  await button.tap();
  await expect(search).toBeVisible();
  await openTab(page, 'Zahlungen');
  await expect(page).toHaveURL(/\/payments(?:\?|$)/);
  await expect(search).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Zahlungen', exact: true }),
  ).toBeVisible();
  await page.route('**/admin/events', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await openTab(page, 'Nennungen');
  await button.tap();
  // Paul has two demo nominations (double start); Thomas identifies exactly one row.
  await search.locator('input').fill('Thomas');
  await expect(page.locator('.nb-mrow')).toHaveCount(1);
  await expect(page).toHaveURL(/search=Thomas/);
  await page.goBack();
  await expect(search).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Suche entfernen' }),
  ).toContainText('Thomas');
  await expect(page).toHaveURL(/search=Thomas/);
  await page.getByRole('button', { name: 'Suche entfernen' }).tap();
  await expect(page.locator('.nb-mrow').nth(1)).toBeVisible();
  await button.tap();
  await search.locator('input').press('Escape');
  await expect(search).toHaveCount(0);
  // Every gesture remains reachable without touch, including in WebKit.
  const menu = page
    .getByRole('button', { name: /Weitere Aktionen für/ })
    .first();
  await menu.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: /^Aktionen für/ });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Schließen', exact: true }).click();
  await context.close();
});
