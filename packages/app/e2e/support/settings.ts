import { expect, type Page } from '@playwright/test';

/** Open an account destination through the desktop profile menu or phone account sheet. */
export async function openProfileEntry(
  page: Page,
  name: 'Einstellungen' | 'Passkeys & Passwort' | 'Angemeldete Geräte',
) {
  if (name === 'Einstellungen') {
    if (
      await page
        .getByLabel('Einstellungen durchsuchen', { exact: true })
        .isVisible()
    )
      return;
    // Phone sub-pages return through their back header; desktop uses the profile menu.
    const back = page
      .getByRole('button', { name: 'Zurück zu Einstellungen', exact: true })
      .first();
    if (await back.isVisible()) {
      await back.click();
      await expect(
        page.getByLabel('Einstellungen durchsuchen', { exact: true }),
      ).toBeVisible();
      return;
    }
  }
  const account = page.getByRole('button', { name: 'Konto', exact: true });
  const desktop = page.locator('.nb-user-button[title="Profilmenü"]');
  await expect(
    account.or(desktop).filter({ visible: true }).first(),
  ).toBeVisible();
  if (await account.isVisible()) {
    await account.click();
    const sheet = page.getByRole('dialog', { name: 'Konto', exact: true });
    await sheet.getByRole('button', { name, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    // Let the account sheet settle its history entry before another navigation.
    await page.waitForTimeout(800);
  } else {
    await desktop.click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  }
  // Wait for the destination itself, so the next click never races the route change.
  if (name === 'Einstellungen')
    await expect(
      page.getByLabel('Einstellungen durchsuchen', { exact: true }),
    ).toBeVisible();
}

/** Settings overview cards include descriptions/status in their accessible names. */
export async function openSettingsCard(page: Page, label: string) {
  await page
    .getByRole('button')
    .filter({
      has: page.getByText(label, { exact: true }).and(page.locator('strong')),
    })
    .click();
}
