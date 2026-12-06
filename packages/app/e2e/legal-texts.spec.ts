import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';

// Real authenticated shell, deterministic legal snapshots; never change shared club texts.
for (const width of [1440, 1024, 390]) {
  test(`legal texts require explicit adoption at ${width}px`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
      locale: 'de-DE',
    });
    const page = await context.newPage();
    let writes = 0;
    let adopted = {
      id: 'snapshot-old',
      templateVersion: 'v1',
      text: '<script>danger()</script>\nVereinseigener Text',
      createdAt: '2026-01-01T00:00:00Z',
    };
    await page.route('**/admin/legal-texts**', async (route) => {
      if (route.request().method() === 'PUT') {
        writes++;
        adopted = {
          ...adopted,
          ...route.request().postDataJSON(),
          id: 'snapshot-new',
        };
        await route.fulfill({ json: { adopted } });
      } else {
        await route.fulfill({
          json: {
            documents: [
              {
                kind: 'privacy',
                templateVersion: 'v2',
                suggestedText: 'Neue Vorlage',
                adopted,
                updateAvailable: adopted.templateVersion !== 'v2',
              },
            ],
            context: {
              smtpProvider: 'SMTP Anbieter',
              hostingOperator: 'Verein',
              participantRetentionMonths: 24,
            },
          },
        });
      }
    });
    try {
      await signInAsAdmin(page);
      await page.goto('/app#legal-texts-privacy');
      await expect(
        page.getByRole('region', { name: 'Rechtstexte', exact: true }),
      ).toContainText('Vorlage, keine Rechtsberatung');
      const editor = page.getByRole('textbox', {
        name: 'Datenschutz bearbeiten',
      });
      await expect(editor).toHaveValue(adopted.text);
      await expect(
        page.getByText('Eine neue Vorlage ist verfügbar.', { exact: false }),
      ).toBeVisible();
      if (process.env.LEGAL_SCREENSHOT_DIR) {
        mkdirSync(process.env.LEGAL_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({
          path:
            process.env.LEGAL_SCREENSHOT_DIR + '/settings-' + width + '.png',
          fullPage: true,
        });
      }
      expect(writes).toBe(0);
      await page
        .getByRole('button', { name: 'Vorlagenvergleich anzeigen' })
        .click();
      await expect(
        page.getByRole('textbox', { name: 'Bisher übernommener Text' }),
      ).toHaveValue(adopted.text);
      await expect(
        page.getByRole('textbox', { name: 'Aktueller Vorschlag' }),
      ).toHaveValue('Neue Vorlage');
      await page
        .getByRole('button', { name: 'Aktuelle Vorlage in den Entwurf laden' })
        .click();
      await expect(editor).toHaveValue('Neue Vorlage');
      expect(writes).toBe(0);
      await editor.fill('Individuell geprüfter Text');
      await page
        .getByRole('button', { name: 'Datenschutz ausdrücklich übernehmen' })
        .click();
      await expect(
        page.getByRole('status').filter({ hasText: 'Rechtstext übernommen.' }),
      ).toBeVisible();
      expect(writes).toBe(1);
      expect(adopted.text).toBe('Individuell geprüfter Text');
      expect(adopted.templateVersion).toBe('v2');
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.route('**/public/legal-texts/privacy', (route) =>
        route.fulfill({ json: { kind: 'privacy', ...adopted } }),
      );
      await page.goto('/legal/privacy');
      await expect(
        page.getByRole('heading', { name: 'Datenschutz' }),
      ).toBeVisible();
      await expect(page.getByText('Individuell geprüfter Text')).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
