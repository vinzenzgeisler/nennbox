import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { appearanceAdmin as setupLanguageAdmin } from './support/appearance-admin.js';
import { adminApiHeaders, openEventSetup } from './support/admin-session.js';

test('setup retains offered languages across creation, editing and copying', async ({
  browser,
  page: bootstrap,
}) => {
  test.setTimeout(120_000);
  // The helper invites a unique administrator; participant/admin identities are not reused.
  const { page, context } = await setupLanguageAdmin(browser, bootstrap);
  try {
    await openEventSetup(page);
    await page.waitForLoadState('networkidle');
    await page
      .getByRole('button', { name: 'Neue Veranstaltung einrichten' })
      .click();
    const group = page.getByRole('group', {
      name: 'Angebotene Sprachen',
      exact: true,
    });
    await expect(group.getByLabel('Deutsch', { exact: true })).toBeChecked();
    await expect(group.getByLabel('Englisch', { exact: true })).toBeChecked();
    await expect(
      group.getByLabel('Tschechisch · in Vorbereitung'),
    ).toBeDisabled();
    await expect(group.getByLabel('Polnisch · in Vorbereitung')).toBeDisabled();
    await group.getByLabel('Deutsch', { exact: true }).uncheck();
    await expect(group.getByLabel('Englisch', { exact: true })).toBeDisabled();
    const suffix = randomUUID().slice(0, 8);
    await page
      .getByLabel('Name der Veranstaltung', { exact: true })
      .fill('Sprachen ' + suffix);
    await page.getByLabel('Beginn', { exact: true }).fill('2027-06-01');
    await page.getByLabel('Ende', { exact: true }).fill('2027-06-02');
    await page
      .getByRole('button', { name: 'Weiter zu Klassen', exact: true })
      .click();
    await page.getByLabel('Klassenname').first().fill('Tourenwagen');
    await page.getByLabel('Kürzel', { exact: true }).first().fill('TOUR');
    await page.getByLabel('Startgeld in Euro').first().fill('25,00');
    await page
      .getByRole('button', { name: 'Weiter zur Zahlung', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Weiter zur Prüfung', exact: true })
      .click();
    const creation = page.waitForResponse(
      (response) =>
        response.url().endsWith('/admin/events/setup') &&
        response.request().method() === 'POST',
    );
    await page
      .getByRole('button', { name: 'Veranstaltung anlegen', exact: true })
      .click();
    const created = await creation;
    expect(created.status(), await created.text()).toBe(201);
    const event = (await created.json()) as {
      id: string;
      slug: string;
      languages: string[];
    };
    expect(event.languages).toEqual(['en']);
    // The creation wizard may copy the seed event's German source text.
    // Make this isolated event explicitly incomplete for the readiness scenario.
    const cleared = await page.request.put(
      '/admin/events/' + event.id + '/consents',
      {
        headers: await adminApiHeaders(context),
        data: { terms: [] },
      },
    );
    expect(cleared.status()).toBe(200);
    await expect(page).toHaveURL(
      new RegExp('/app/events/' + event.slug + '/settings/setup$'),
    );
    await page.reload();
    await expect(
      group.getByLabel('Deutsch', { exact: true }),
    ).not.toBeChecked();
    await expect(group.getByLabel('Englisch', { exact: true })).toBeChecked();
    await group.getByLabel('Deutsch', { exact: true }).check();
    await group.getByLabel('Englisch', { exact: true }).uncheck();
    const patch = page.waitForResponse(
      (response) =>
        response.url().endsWith('/admin/events/' + event.id) &&
        response.request().method() === 'PATCH',
    );
    await page
      .getByRole('button', { name: 'Entwurf speichern', exact: true })
      .click();
    const saved = await patch;
    expect(saved.status(), await saved.text()).toBe(200);
    expect((await saved.json()).languages).toEqual(['de']);
    await page.reload();
    await expect(group.getByLabel('Deutsch', { exact: true })).toBeChecked();
    await expect(
      group.getByLabel('Englisch', { exact: true }),
    ).not.toBeChecked();
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(
      page.getByText('Für Deutsch fehlen noch', { exact: false }),
    ).toBeVisible();
    expect(
      await group
        .locator('..')
        .evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true);
    if (process.env.DESIGN_VERIFICATION_DIR) {
      await mkdir(process.env.DESIGN_VERIFICATION_DIR, { recursive: true });
      await group.scrollIntoViewIfNeeded();
      await group.locator('..').screenshot({
        path: process.env.DESIGN_VERIFICATION_DIR + '/setup-readiness-390.png',
      });
    }
    await expect(
      page.getByText('Für Deutsch fehlen noch', { exact: false }),
    ).toBeVisible();
    const setupUrl = page.url();
    await page
      .getByRole('button', {
        name: 'Rechtstexte bearbeiten',
        exact: true,
      })
      .click();
    await expect(
      page.getByRole('heading', {
        name: 'Teilnahmebedingungen und Einwilligungen',
        exact: true,
      }),
    ).toBeFocused();
    await expect(page).toHaveURL(new RegExp('#settings/registration/'));
    await page.goto(setupUrl);
    await expect(group.getByLabel('Deutsch', { exact: true })).toBeChecked();
    // Live onboarding intentionally requires desktop, independent of the settings view.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByRole('button', { name: 'Neue Veranstaltung einrichten' })
      .click();
    await expect(
      page.getByLabel('Name der Veranstaltung', { exact: true }),
    ).toHaveValue('');
    await expect(group.getByLabel('Deutsch', { exact: true })).toBeChecked();
    await expect(
      group.getByLabel('Englisch', { exact: true }),
    ).not.toBeChecked();
  } finally {
    await context.close();
  }
});
