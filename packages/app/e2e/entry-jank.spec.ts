import { expect, test, type Page } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

async function observe(page: Page) {
  await page.evaluate(() => {
    const data = {
      shifts: 0,
      cls: 0,
      removedPreviews: 0,
      removedRows: 0,
      pointerCancels: 0,
      touches: 0,
      sources: [] as unknown[],
    };
    Object.assign(window, { jank: data });
    new PerformanceObserver((list) => {
      for (const item of list.getEntries()) {
        const shift = item as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources: {
            node: Element;
            previousRect: DOMRect;
            currentRect: DOMRect;
          }[];
        };
        data.sources.push(
          ...shift.sources.map((source) => ({
            node: source.node?.className,
            text: source.node?.textContent?.slice(0, 60),
            before: source.previousRect,
            after: source.currentRect,
          })),
        );
        data.shifts += shift.value;
        if (!shift.hadRecentInput) data.cls += shift.value;
      }
    }).observe({ type: 'layout-shift' });
    new MutationObserver((records) => {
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
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('pointercancel', () => data.pointerCancels++);
    document.addEventListener('touchstart', () => data.touches++, {
      passive: true,
    });
  });
}
async function metrics(page: Page) {
  return page.evaluate(() => (window as unknown as { jank: object }).jank);
}
async function touch(page: Page, dx: number, dy = 0) {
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
  for (let step = 1; step <= 10; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }],
    });
    await page.waitForTimeout(20);
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}

test('desktop preview stability measurement', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Nennungen', exact: true }),
  ).toBeVisible();
  await chooseEvent(page, 'Historischer Bergpreis 2027');
  const rows = page.locator('.nb-entry-list-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().locator('[data-entry-action]').click();
  await expect(page.locator('.nb-preview-panel')).toBeVisible();
  await page.waitForTimeout(800);
  await page.route(new RegExp('/admin/entries/[^/?]+$'), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  let requests = 0;
  page.on('request', (request) => {
    if (new RegExp('/admin/entries/[^/?]+$').test(request.url())) requests++;
  });
  await observe(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,blink.user_timing,loading',
    transferMode: 'ReturnAsStream',
  });
  const first = await rows.first().boundingBox();
  await rows.first().locator('[data-entry-action]').click();
  await page.waitForTimeout(750);
  console.log(
    'SAME ROW',
    JSON.stringify({
      requests,
      ...(await metrics(page)),
      first,
      after: await rows.first().boundingBox(),
    }),
  );
  await observe(page);
  await rows.nth(1).locator('[data-entry-action]').click();
  await page.waitForTimeout(750);
  console.log(
    'CHANGED ROW',
    JSON.stringify({
      requests,
      ...(await metrics(page)),
      after: await rows.first().boundingBox(),
    }),
  );
  await observe(page);
  await rows.nth(2).locator('[data-entry-action]').dblclick({ delay: 100 });
  await page.waitForTimeout(850);
  console.log(
    'DOUBLE CLICK',
    JSON.stringify({
      requests,
      detail: await page.locator('.nb-entry-page').count(),
      ...(await metrics(page)),
    }),
  );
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
  await info.attach('performance-trace', {
    body: trace,
    contentType: 'application/json',
  });
});

test('phone touch and search measurement', async ({ browser }, info) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Nennungen', exact: true }),
  ).toBeVisible();
  await chooseEvent(page, 'Historischer Bergpreis 2027');
  await expect(page.locator('.nb-mrow').first()).toBeVisible();
  await page.waitForTimeout(800);
  await observe(page);
  await touch(page, -110);
  console.log(
    'TOUCH LEFT',
    JSON.stringify({
      action: await page.locator('.nb-mrow-swipe-action').allTextContents(),
      ...(await metrics(page)),
    }),
  );
  await page.waitForTimeout(500);
  await page.locator('.nb-float-search').tap();
  await expect(page.locator('.nb-number-search')).toBeVisible();
  await page.locator('h1').tap();
  console.log(
    'OUTSIDE SEARCH',
    await page.locator('.nb-number-search').count(),
  );
  if (await page.locator('.nb-search-done').count())
    await page.locator('.nb-search-done').tap();
  await page.locator('.nb-float-search').tap();
  console.log(
    'BAR SEARCH',
    JSON.stringify({
      search: await page.locator('.nb-number-search').count(),
      barVisible: await page.locator('.nb-float-search').isVisible(),
    }),
  );
  if (await page.locator('.nb-search-done').count())
    await page.locator('.nb-search-done').tap();
  await page.locator('.nb-float-search').tap();
  await page.goBack();
  await page.waitForTimeout(500);
  console.log(
    'BACK SEARCH',
    JSON.stringify({
      search: await page.locator('.nb-number-search').count(),
      url: page.url(),
      ...(await metrics(page)),
    }),
  );
  await info.attach('phone-measurement', {
    body: JSON.stringify(await metrics(page)),
    contentType: 'application/json',
  });
  await context.close();
});
