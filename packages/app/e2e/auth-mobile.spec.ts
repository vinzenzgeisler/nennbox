import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;

for (const [width, touch, compact] of [
  [320, true, true],
  [390, true, true],
  [768, true, true],
  [768, false, false],
  [1024, false, false],
  [1280, false, false],
  [1440, false, false],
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
    await page.route('**/auth/config', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        json: { ...(await response.json()), previewMailbox: true },
      });
    });
    try {
      await page.goto('/app');
      const root = page.locator('.nb-signin');
      await expect(root).toBeVisible({ timeout: 20000 });
      expect(await root.getAttribute('data-compact')).toBe(
        compact ? 'true' : null,
      );
      await expect(root.getByRole('status')).toContainText('VORSCHAU');
      const email = page.locator('input[name=email]');
      const next = root.locator('button[type=submit]');
      await expect(email).toBeVisible();
      if (compact) {
        await expect(root.locator('.nb-signin-brand')).toHaveCSS(
          'background-color',
          'rgba(0, 0, 0, 0)',
        );
        await expect(root.locator('.nb-text-input > span').first()).toHaveCSS(
          'text-transform',
          'none',
        );
        await expect(root.locator('.nb-text-input > span').first()).toHaveCSS(
          'font-size',
          '13px',
        );
        await expect(root.locator('.nb-text-input > span').first()).toHaveCSS(
          'font-weight',
          '600',
        );
        await expect(root).toHaveCSS('background-color', 'rgb(242, 244, 247)');
        await expect(root.locator('h1')).toHaveCSS('font-size', '32px');
        await expect(next.locator('.nb-button-signal')).toBeHidden();
        expect((await email.boundingBox())!.width).toBeCloseTo(
          (await next.boundingBox())!.width,
          0,
        );
      } else {
        await expect(root).toHaveCSS('background-color', 'rgb(247, 247, 245)');
      }
      if (compact || width >= 1024) {
        await expect(next.locator('.nb-button-signal')).toBeHidden();
        await expect(next).toHaveText('Weiter');
        const label = root.locator('.nb-text-input > span').first();
        await expect(label).toHaveText('E-Mail-Adresse');
        await expect(label).toHaveCSS('text-transform', 'none');
        await expect(label).toHaveCSS('font-family', /inter/i);
        const passkey = root.getByRole('button', {
          name: 'Mit Passkey anmelden',
        });
        if (await passkey.isVisible()) {
          await expect(passkey).toHaveClass(/nb-secondary/);
          await expect(passkey).toHaveCSS(
            'background-color',
            'rgba(0, 0, 0, 0)',
          );
        }
      } else {
        await expect(next.locator('.nb-button-signal')).toBeVisible();
      }
      if (evidence && width === 390) {
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({ path: `${evidence}/auth-login-390.png` });
      }
      await email.fill(`mobile-layout-${width}-${touch}@example.test`);
      await expect(next).toHaveClass(/nb-primary/);
      await expect(next).toHaveCSS('background-color', 'rgb(25, 59, 48)');
      await next.click();
      const code = page.locator('input[name=code]');
      await expect(code).toBeVisible();
      await expect(code).toHaveAttribute('inputmode', 'numeric');
      await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
      if (evidence && width === 390)
        await page.screenshot({ path: `${evidence}/auth-code-390.png` });

      const signInLabelTracking = await root
        .locator('.nb-text-input > span')
        .first()
        .evaluate((label) => getComputedStyle(label).letterSpacing);
      await page.goto('/events/test/my-entry');
      const portal = page.locator('.driver-portal');
      await expect(portal.locator('.driver-portal-access')).toBeVisible();
      expect(await portal.getAttribute('data-compact')).toBe(
        compact ? 'true' : null,
      );
      await expect(portal.getByRole('status')).toContainText('VORSCHAU');
      const portalEmail = portal.locator('input[type=email]');
      const send = portal.locator('button[type=submit]');
      if (compact) {
        await expect(portal).toHaveCSS(
          'background-color',
          'rgb(242, 244, 247)',
        );
        for (const label of [
          portal.locator('.nb-field > span').first(),
          portal.locator('.driver-portal-intro > .driver-portal-eyebrow'),
        ]) {
          await expect(label).toHaveCSS('font-size', '13px');
          await expect(label).toHaveCSS('font-weight', '600');
          await expect(label).toHaveCSS('text-transform', 'none');
          await expect(label).toHaveCSS('letter-spacing', signInLabelTracking);
          await expect(label).toHaveCSS('font-family', /inter/i);
        }
        await expect(portal.locator('h1')).toHaveCSS('font-size', '32px');
        await expect(send.locator('.nb-button-signal')).toBeHidden();
        expect((await portalEmail.boundingBox())!.width).toBeCloseTo(
          (await send.boundingBox())!.width,
          0,
        );
      }
      if (compact || width >= 1024) {
        await expect(send.locator('.nb-button-signal')).toBeHidden();
        await expect(send).toHaveClass(/nb-primary/);
        await expect(send).toHaveCSS('background-color', 'rgb(25, 59, 48)');
        const label = portal.locator('.nb-field > span').first();
        await expect(label).toHaveText('E-Mail-Adresse');
        await expect(label).toHaveCSS('text-transform', 'none');
        await expect(label).toHaveCSS('font-family', /inter/i);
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
