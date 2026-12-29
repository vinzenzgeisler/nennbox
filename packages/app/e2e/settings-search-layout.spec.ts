import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';
import { chooseEvent } from './support/phone.js';

test('desktop settings search aligns its count and event breadcrumb', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  await openProfileEntry(page, 'Einstellungen');
  const navigation = page.getByRole('navigation', {
    name: 'Abschnittsnavigation',
  });
  await expect(
    navigation.getByRole('link', { name: 'Alle Einstellungen' }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    navigation.getByRole('link', { name: 'Formular', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Einstellungen durchsuchen').fill('Kasse');
  const results = page.getByRole('region', { name: 'Gefundene Einstellungen' });
  await expect(results.getByRole('status')).toContainText(
    'Einstellungen gefunden',
  );
  const rows = results.locator('.nb-app-settings-list');
  await expect(rows).toBeVisible();
  const count = results.getByRole('status');
  const countBox = await count.boundingBox();
  const rowsBox = await rows.boundingBox();
  expect(countBox!.y + countBox!.height).toBeLessThan(rowsBox!.y);
  expect(Math.abs(countBox!.x - rowsBox!.x)).toBeLessThanOrEqual(1);
  expect(
    await count.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe('12.5px');
  const breadcrumb = page.locator('.nb-shell-event-breadcrumb');
  const eventBox = await breadcrumb.getByRole('combobox').boundingBox();
  const slashBox = await breadcrumb
    .getByText('/', { exact: true })
    .boundingBox();
  expect(slashBox!.x - eventBox!.x - eventBox!.width).toBeLessThanOrEqual(6);
  await expect(breadcrumb).toContainText('Einstellungen');
  const screenshotDirectory = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (screenshotDirectory) {
    mkdirSync(screenshotDirectory, { recursive: true });
    await page.screenshot({
      path: screenshotDirectory + '/settings-kasse-1440.png',
    });
  }
});

for (const width of [1440, 390]) {
  test(
    'settings content keeps responsive navigation and live field modes at ' +
      width +
      'px',
    async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 1000 });
      await signInAsAdmin(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
      ).toBeVisible();
      await chooseEvent(page, 'Historischer Bergpreis 2027');
      await openProfileEntry(page, 'Einstellungen');
      const navigation = page.getByRole('navigation', {
        name: 'Abschnittsnavigation',
      });
      if (width === 390) await expect(navigation).toHaveCount(0);
      else
        await expect(
          navigation.getByRole('link', { name: 'Alle Einstellungen' }),
        ).toHaveAttribute('aria-current', 'true');
      const capture = async (name: string) => {
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth,
            ),
          )
          .toBe(true);
        if (!process.env.NENNBOX_DESIGN_EVIDENCE) return;
        mkdirSync(process.env.NENNBOX_DESIGN_EVIDENCE, { recursive: true });
        await page.evaluate(async () => {
          await document.fonts.ready;
          window.scrollTo(0, 0);
          document.querySelectorAll<HTMLElement>('*').forEach((element) => {
            if (element.scrollTop) element.scrollTop = 0;
          });
        });
        await page.screenshot({
          path:
            process.env.NENNBOX_DESIGN_EVIDENCE +
            '/after-' +
            name +
            '-' +
            width +
            '.png',
        });
      };
      await expect(page.getByLabel('Einstellungen durchsuchen')).toBeVisible();
      await capture('einstellungen');
      await openSettingsCard(page, 'Formular');
      await expect(
        page.getByRole('combobox', { name: 'Geltungsbereich' }),
      ).toBeVisible();
      const modes = page.getByRole('radiogroup', {
        name: 'Telefon',
        exact: true,
      });
      const phone = page.locator('.registration [aria-label="Telefon"]');
      await modes.getByRole('radio', { name: 'Pflicht', exact: true }).check();
      await expect(phone).toHaveAttribute('required', '');
      await modes.getByRole('radio', { name: 'Aus', exact: true }).check();
      await expect(phone).toHaveCount(0);
      await modes
        .getByRole('radio', { name: 'Freiwillig', exact: true })
        .check();
      await expect(phone).not.toHaveAttribute('required');
      const preview = page.getByRole('complementary', {
        name: 'Live-Vorschau',
        exact: true,
      });
      const primary = page
        .locator('.nb-app-settings-editor-columns > .nb-app-stack')
        .first();
      const secondary = page.locator('.nb-app-settings-editor-secondary');
      const previewBox = await preview.boundingBox();
      const primaryBox = await primary.boundingBox();
      const secondaryBox = await secondary.boundingBox();
      if (width === 390) {
        expect(previewBox!.y).toBeGreaterThan(
          primaryBox!.y + primaryBox!.height,
        );
        expect(previewBox!.y + previewBox!.height).toBeLessThan(
          secondaryBox!.y,
        );
        await expect(
          page.getByRole('heading', {
            level: 2,
            name: 'Formular',
            exact: true,
          }),
        ).toHaveCount(0);
      } else
        expect(previewBox!.x).toBeGreaterThan(
          primaryBox!.x + primaryBox!.width,
        );
      await capture('formular-konfiguration');
      await openProfileEntry(page, 'Einstellungen');
      await openSettingsCard(page, 'Zahlungsarten');
      await expect(
        page.getByLabel('Kasse vor Ort anbieten', { exact: true }),
      ).toBeVisible();
      const onSite = page.getByLabel('Kasse vor Ort anbieten', { exact: true });
      const enabled = await onSite.isChecked();
      await onSite.check();
      await expect(
        page.getByText('Für Teilnehmende ist die Zahlung vor Ort möglich.', {
          exact: false,
        }),
      ).toBeVisible();
      await onSite.uncheck();
      await expect(
        page.getByText('Für Teilnehmende ist die Zahlung vor Ort möglich.', {
          exact: false,
        }),
      ).toHaveCount(0);
      await onSite.setChecked(enabled);
      await expect(
        page.getByRole('button', {
          name: 'Zahlungseinstellungen speichern',
          exact: true,
        }),
      ).toBeVisible();
      await capture('zahlungsarten');
    },
  );
}
