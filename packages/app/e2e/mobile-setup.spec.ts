import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

for (const role of ['admin', 'office']) {
  test(`empty organization on phone: ${role}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.route('**/admin/events', (route) => route.fulfill({ json: [] }));
    await page.route('**/admin/session', (route) =>
      route.fulfill({ json: { role } }),
    );
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', {
        name:
          role === 'admin'
            ? 'Am Computer einrichten'
            : 'Dein Verein richtet NENNBOX gerade ein.',
      }),
    ).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Link an meine E-Mail senden' }),
    ).toHaveCount(role === 'admin' ? 1 : 0);
    if (role === 'admin') {
      await page.route('**/admin/setup-link', (route) =>
        route.fulfill({ status: 204 }),
      );
      await page
        .getByRole('button', { name: 'Link an meine E-Mail senden' })
        .click();
      await expect(page.getByRole('status')).toContainText('Der Link wurde');
      mkdirSync('.openclaw/evidence', { recursive: true });
      await page.screenshot({
        path: '.openclaw/evidence/mobile-setup-390.png',
        fullPage: true,
      });
    }
    await context.close();
  });
}
