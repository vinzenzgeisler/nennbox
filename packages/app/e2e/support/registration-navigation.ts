import { expect, type Page } from '@playwright/test';

export async function continueRegistration(page: Page, from: string) {
  await expect(
    page.locator('#registration-form > fieldset > legend'),
  ).toHaveText(from);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
}

export async function startRegistration(
  page: Page,
  classOption: string | { label: string },
) {
  await expect(
    page.getByRole('group', { name: 'Deine Nennung', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Klasse', { exact: true }).selectOption(classOption);
  await continueRegistration(page, 'Deine Nennung');
  await expect(
    page.getByRole('group', { name: 'Fahrer', exact: true }),
  ).toBeVisible();
}

/** Only empty optional steps may be skipped; required inputs still block Weiter. */
export async function passOptionalRegistrationSteps(
  page: Page,
  target: 'Notfall & Gesundheit' | 'Bestätigungen',
) {
  const legend = page.locator('#registration-form > fieldset > legend');
  // Each optional step occurs at most once, in this order; never blindly click onward.
  for (const optional of ['Beifahrer', 'Notfall & Gesundheit']) {
    if (optional === target) break;
    if ((await legend.textContent())?.trim() === optional) {
      await continueRegistration(page, optional);
      await expect(legend).not.toHaveText(optional);
    }
  }
  await expect(legend).toHaveText(target);
}
