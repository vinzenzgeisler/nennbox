import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;

for (const [width, touch, compact] of [
  [320, true, true],
  [390, true, true],
  [768, true, true],
  [768, false, false],
  [1280, false, false],
] as const) {
  test(`auth surfaces at ${width}px, touch=${touch}`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height: 844 },
      hasTouch: touch,
      isMobile: touch,
      locale: 'de-DE',
    });
    const page = await context.newPage();
    // This spec verifies the code-step layout, not delivery or account authentication.
    await page.route('**/auth/email-code/request', (route) =>
      route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: '{}',
      }),
    );
    try {
      await page.goto('/app');
      const root = page.locator('.nb-signin');
      await expect(root).toBeVisible({ timeout: 20000 });
      expect(await root.getAttribute('data-compact')).toBe(
        compact ? 'true' : null,
      );
      const email = page.locator('input[name=email]');
      const next = root.locator('button[type=submit]');
      await expect(email).toBeVisible();
      if (compact) {
        await expect(root).toHaveCSS('background-color', 'rgb(242, 244, 247)');
        await expect(root.locator('h1')).toHaveCSS('font-size', '32px');
        await expect(next.locator('.nb-button-signal')).toBeHidden();
        expect((await email.boundingBox())!.width).toBeCloseTo(
          (await next.boundingBox())!.width,
          0,
        );
      } else {
        await expect(next.locator('.nb-button-signal')).toBeVisible();
        await expect(root).toHaveCSS('background-color', 'rgb(247, 247, 245)');
      }
      if (evidence && width === 390) {
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({ path: `${evidence}/auth-login-390.png` });
      }
      await email.fill(`mobile-layout-${width}-${touch}@example.test`);
      await next.click();
      const code = page.locator('input[name=code]');
      await expect(code).toBeVisible();
      await expect(code).toHaveAttribute('inputmode', 'numeric');
      await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
      if (evidence && width === 390)
        await page.screenshot({ path: `${evidence}/auth-code-390.png` });

      await page.goto('/events/test/my-entry');
      const portal = page.locator('.driver-portal');
      await expect(portal.locator('.driver-portal-access')).toBeVisible();
      expect(await portal.getAttribute('data-compact')).toBe(
        compact ? 'true' : null,
      );
      const portalEmail = portal.locator('input[type=email]');
      const send = portal.locator('button[type=submit]');
      if (compact) {
        await expect(portal).toHaveCSS(
          'background-color',
          'rgb(242, 244, 247)',
        );
        await expect(portal.locator('h1')).toHaveCSS('font-size', '32px');
        await expect(send.locator('.nb-button-signal')).toBeHidden();
        expect((await portalEmail.boundingBox())!.width).toBeCloseTo(
          (await send.boundingBox())!.width,
          0,
        );
      } else {
        await expect(send.locator('.nb-button-signal')).toBeVisible();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (evidence && width === 390)
        await page.screenshot({ path: `${evidence}/auth-my-entry-390.png` });
    } finally {
      await context.close();
    }
  });
}
