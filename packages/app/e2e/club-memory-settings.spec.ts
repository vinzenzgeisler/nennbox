import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { openAccountEntry } from './support/phone.js';
import { openSettingsCard } from './support/settings.js';

// Own isolated stack only; organization settings are deliberately changed and restored.
test('club memory settings: default off, month selection and confirmed disable at 1440/390', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shots = process.env.MEMORY_SETTINGS_SHOTS;
    const capture = async (state: string) => {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      await page.screenshot({
        path: shots + '/memory-' + width + '-' + state + '.png',
        fullPage: true,
      });
    };
    try {
      await signInAsAdmin(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen' }),
      ).toBeVisible({ timeout: 60_000 });
      await openAccountEntry(page, 'Einstellungen', width);
      await openSettingsCard(page, 'Teilnehmer-Gedächtnis');
      const checkbox = page.getByRole('checkbox', {
        name: 'Teilnehmer-Gedächtnis anbieten',
      });
      const retention = page.getByRole('combobox', {
        name: 'Aufbewahrung nach letzter Nutzung',
      });
      const save = page.getByRole('button', {
        name: 'Änderungen speichern',
        exact: true,
      });
      await expect(checkbox).not.toBeChecked();
      await expect(retention).toHaveValue('default');
      await expect(
        page.getByText('Keine Gesundheitsdaten und keine Angaben Dritter.', {
          exact: false,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Alle Einstellungen', exact: true }),
      ).toHaveCount(0);
      await capture('off');
      await checkbox.check();
      await retention.selectOption('548');
      await save.click();
      await expect(
        page.getByText('Gedächtnis-Einstellungen gespeichert.', {
          exact: true,
        }),
      ).toBeVisible();
      await page.reload();
      await expect(checkbox).toBeChecked();
      await expect(retention).toHaveValue('548');
      await capture('on');
      await checkbox.uncheck();
      await save.click();
      const dialog = page.getByRole('dialog', {
        name: 'Gedächtnis ausschalten?',
      });
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByText('Bestehende Nennungen bleiben erhalten.', {
          exact: false,
        }),
      ).toBeVisible();
      await capture('confirm');
      await dialog
        .getByRole('button', { name: 'Abbrechen', exact: true })
        .click();
      await expect(dialog).not.toBeVisible();
      await save.click();
      await dialog
        .getByRole('button', {
          name: 'Ausschalten und Gedächtnis löschen',
          exact: true,
        })
        .click();
      await expect(
        page.getByText('Gedächtnis-Einstellungen gespeichert.', {
          exact: true,
        }),
      ).toBeVisible();
      await retention.selectOption('default');
      await save.click();
      await expect(
        page.getByText('Gedächtnis-Einstellungen gespeichert.', {
          exact: true,
        }),
      ).toBeVisible();
      await page.reload();
      await expect(checkbox).not.toBeChecked();
      await expect(retention).toHaveValue('default');
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  }
});
