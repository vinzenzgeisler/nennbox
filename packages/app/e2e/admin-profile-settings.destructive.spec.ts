import { expect, test, type Page } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

async function savePayments(page: Page) {
  await page
    .getByRole('button', {
      name: 'Zahlungseinstellungen speichern',
      exact: true,
    })
    .click();
  const confirmation = page.getByRole('button', {
    name: 'Änderung bestätigen',
    exact: true,
  });
  const saved = page.getByText('Zahlungseinstellungen gespeichert.', {
    exact: true,
  });
  await expect
    .poll(
      async () => (await confirmation.isVisible()) || (await saved.isVisible()),
    )
    .toBe(true);
  if (await confirmation.isVisible()) await confirmation.click();
  await expect(saved).toBeVisible();
}

// Changes are restored; run after shared-data specs so profile/payment mutations cannot race.
for (const width of [1440, 390]) {
  test(`profile/settings preserve all editors and field destinations at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 1000 });
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { name: 'Nennungen', exact: true }),
    ).toBeVisible();
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    await openProfileEntry(page, 'Einstellungen');
    await expect(
      page.getByLabel('Einstellungen durchsuchen', { exact: true }),
    ).toBeVisible();
    if (width === 1440)
      await expect(
        page
          .locator('.nb-admin-nav')
          .getByRole('button', { name: 'Einstellungen', exact: true }),
      ).toHaveCount(0);
    for (const label of [
      'Eckdaten & Klassen',
      'Nennungsablauf',
      'Formular',
      'Unterlagen',
      'Teilnehmerbereich',
      'Zahlungsarten',
      'Druck',
      'E-Mail-Vorlagen',
      'Vereinsdaten',
      'Rechtstexte',
      'Team & Rollen',
      'Module',
      'Domain',
      'Sicherheitsregeln',
    ]) {
      await openSettingsCard(page, label);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(
        page.getByLabel('Einstellungen durchsuchen', { exact: true }),
      ).toHaveCount(0);
      await openProfileEntry(page, 'Einstellungen');
    }
    const search = page.getByLabel('Einstellungen durchsuchen', {
      exact: true,
    });
    await search.fill('Kasse');
    await page.getByRole('button', { name: /Kasse vor Ort anbieten/ }).click();
    const onSite = page.getByLabel('Kasse vor Ort anbieten', { exact: true });
    await expect(onSite).toBeVisible();
    const original = await onSite.isChecked();
    await onSite.setChecked(!original);
    await savePayments(page);
    await expect(
      page.getByText('Zahlungseinstellungen gespeichert.', { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByLabel('Kasse vor Ort anbieten', { exact: true }),
    ).toBeChecked({ checked: !original });
    await page
      .getByLabel('Kasse vor Ort anbieten', { exact: true })
      .setChecked(original);
    await savePayments(page);
    await expect(
      page.getByText('Zahlungseinstellungen gespeichert.', { exact: true }),
    ).toBeVisible();
    await openProfileEntry(page, 'Einstellungen');
    await page
      .getByLabel('Einstellungen durchsuchen', { exact: true })
      .fill('Druck');
    await openSettingsCard(page, 'Druck');
    const waiver = page.getByLabel('Haftverzichtstext', { exact: true });
    const oldText = await waiver.inputValue();
    await waiver.fill('Abnahme Verwaltung Teil 1');
    await page
      .getByRole('button', {
        name: 'Druckeinstellungen speichern',
        exact: true,
      })
      .click();
    await expect(
      page.getByText('Druckeinstellungen gespeichert.', { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByLabel('Haftverzichtstext', { exact: true }),
    ).toHaveValue('Abnahme Verwaltung Teil 1');
    await page.getByLabel('Haftverzichtstext', { exact: true }).fill(oldText);
    await page
      .getByRole('button', {
        name: 'Druckeinstellungen speichern',
        exact: true,
      })
      .click();
    await expect(
      page.getByText('Druckeinstellungen gespeichert.', { exact: true }),
    ).toBeVisible();
    await openProfileEntry(page, 'Einstellungen');
    await page
      .getByLabel('Einstellungen durchsuchen', { exact: true })
      .fill('Bestätigungsdauer');
    await expect(
      page.getByRole('region', { name: 'Gefundene Einstellungen' }),
    ).toContainText('Bestätigungsfrist');
    await page.getByRole('button', { name: /Bestätigungsfrist/ }).click();
    await expect(
      page.getByLabel('Bestätigungsfrist (Stunden)', { exact: true }),
    ).toBeVisible();
  });
}

test('own name/language persist and greet the signed-in person', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Nennungen', exact: true }),
  ).toBeVisible();
  await page.locator('.nb-user-button').click();
  await page
    .getByRole('menuitem', { name: 'Konto · Name & Sprache', exact: true })
    .click();
  const name = page.getByLabel('Anzeigename', { exact: true });
  await expect(name).toBeVisible();
  let original = await name.inputValue();
  if (!original.trim()) {
    original = 'Community Admin';
    await name.fill(original);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(
      page.getByText('Angaben gespeichert.', { exact: true }),
    ).toBeVisible();
  }
  await name.fill('Mara Beispiel');
  await page.getByRole('combobox', { name: /^Sprache/ }).selectOption('en');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('Details saved.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Übersicht', exact: true }).click();
  await expect(page.locator('.nb-overview-greeting')).toHaveText('Hello Mara');
  await page.reload();
  await page.getByRole('button', { name: 'Übersicht', exact: true }).click();
  await expect(page.locator('.nb-overview-greeting')).toHaveText('Hello Mara');
  await page.locator('.nb-user-button').click();
  await page
    .getByRole('menuitem', { name: 'Account · Name & language', exact: true })
    .click();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
    'Mara Beispiel',
  );
  await page.getByLabel('Display name', { exact: true }).fill(original);
  await page.getByRole('combobox', { name: /^Language/ }).selectOption('de');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Angaben gespeichert.', { exact: true }),
  ).toBeVisible();
});

test('support follows installation capability and help remains usable', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { name: 'Nennungen', exact: true }),
  ).toBeVisible();
  const config = (await (
    await page.request.get('/admin/support/config')
  ).json()) as { enabled: boolean };
  await page.locator('.nb-user-button').click();
  await expect(
    page.getByRole('menuitem', {
      name: 'NENNBOX-Support kontaktieren',
      exact: true,
    }),
  ).toHaveCount(config.enabled ? 1 : 0);
  await page
    .getByRole('menuitem', { name: 'Hilfe öffnen', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Vereinsanleitung öffnen', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();
  await openProfileEntry(page, 'Angemeldete Geräte');
  await expect(page.getByRole('dialog')).toContainText('Angemeldete Geräte');
});
