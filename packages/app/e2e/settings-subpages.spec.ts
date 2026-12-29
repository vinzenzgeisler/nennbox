import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';
import { chooseEvent } from './support/phone.js';

const sections = [
  ['Formular', 'registration'],
  ['Unterlagen', 'documents'],
  ['Teilnehmerbereich', 'participant'],
  ['Zahlungsarten', 'payments'],
  ['Druck', 'print'],
  ['E-Mail-Vorlagen', 'notifications'],
  ['Vereinsdaten', 'club'],
  ['Rechtstexte', 'legal'],
  ['Team & Rollen', 'team'],
  ['Domain', 'domain'],
  ['Sicherheitsregeln', 'security'],
  ['Module', 'modules'],
  ['Nennungsablauf', 'workflow'],
] as const;

for (const width of [1440, 390]) {
  test(
    'all settings subpages preserve working navigation and fit at ' +
      width +
      'px',
    async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 1000 });
      await signInAsAdmin(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
      ).toBeVisible();
      await chooseEvent(page, 'Historischer Bergpreis 2027');
      for (const [title, id] of sections) {
        await openProfileEntry(page, 'Einstellungen');
        await openSettingsCard(page, title);
        await expect(page).toHaveURL(new RegExp('#settings/' + id));
        const navigation = page.getByRole('navigation', {
          name: 'Abschnittsnavigation',
        });
        if (width === 1440) {
          await expect(
            navigation.getByRole('link', { name: title, exact: true }),
          ).toHaveAttribute('aria-current', 'true');
          if (id === 'workflow')
            await expect(
              page.getByRole('button', {
                name: 'Alle Einstellungen',
                exact: true,
              }),
            ).toBeVisible();
          else
            await expect(
              navigation.getByRole('link', {
                name: 'Alle Einstellungen',
                exact: true,
              }),
            ).toBeVisible();
        } else {
          if (id === 'workflow') await expect(navigation).toHaveCount(1);
          else await expect(navigation).toHaveCount(0);
          await expect(
            page.getByRole('heading', { level: 1, name: title, exact: true }),
          ).toBeVisible();
        }
        const editor =
          id === 'workflow'
            ? page.getByRole('region', {
                name: 'Nennungsablauf',
                exact: true,
              })
            : page.locator('.nb-app-section').first();
        await expect(editor).toBeVisible();
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          )
          .toBe(true);
      }
    },
  );
}
