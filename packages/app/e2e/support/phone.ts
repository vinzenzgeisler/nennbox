import { expect, type Page } from '@playwright/test';
import { openProfileEntry } from './settings.js';

/**
 * Phone (390 px, Variante A): the event is chosen in the account sheet behind the profile
 * button; there is no event picker in the page any more.
 */
export async function chooseEventOnPhone(page: Page, name: string) {
  await page.getByRole('button', { name: 'Konto', exact: true }).click();
  await page.getByRole('button', { name: /^Veranstaltung wechseln/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Veranstaltung' });
  await sheet.getByRole('radio', { name: new RegExp(name) }).click();
  await expect(sheet).toHaveCount(0);
  await sheetHistorySettled(page);
}

/**
 * A closed sheet removes its own history entry once the view has settled (BottomSheet, 250 ms) -
 * unless the view changed the URL meanwhile (then the entry stays). Specs that count navigations
 * afterwards give that a moment, so the late `history.back()` cannot land inside their counting.
 */
export async function sheetHistorySettled(page: Page) {
  await page.waitForTimeout(800);
}

/** Goes to a main destination of the floating bar (Übersicht, Nennungen, Zahlungen, Nachrichten). */
export async function openTab(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('button', { name, exact: true })
    .click();
}

/** Desktop: the event picker of the page; phone: the account sheet. */
export async function chooseEvent(page: Page, name: string) {
  const picker = page.getByRole('combobox', { name: 'Veranstaltung' });
  if (await picker.isVisible()) await picker.selectOption({ label: name });
  else await chooseEventOnPhone(page, name);
}

/** Phone account sheet; desktop settings use the profile menu, documents the navigation. */
export async function openAccountEntry(
  page: Page,
  name: 'Einstellungen' | 'Dokumente',
  width: number,
) {
  if (width === 390) {
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Konto' })
      .getByRole('button', { name, exact: true })
      .click();
    await expect(page.getByRole('dialog', { name: 'Konto' })).toHaveCount(0);
    await sheetHistorySettled(page);
  } else if (name === 'Einstellungen') await openProfileEntry(page, name);
  else await page.getByRole('button', { name, exact: true }).click();
}

/** The active event id: the picker's value on desktop, the `eventId` query parameter on the phone. */
export async function currentEventId(page: Page): Promise<string> {
  const picker = page.getByRole('combobox', { name: 'Veranstaltung' });
  if (await picker.isVisible()) return picker.inputValue();
  await expect(page).toHaveURL(/eventId=/);
  return new URL(page.url()).searchParams.get('eventId') ?? '';
}

/** Like `chooseEvent`, by event id: the picker on desktop, the `eventId` query parameter on the phone. */
export async function chooseEventById(page: Page, id: string) {
  const picker = page.getByRole('combobox', { name: 'Veranstaltung' });
  if (await picker.isVisible()) await picker.selectOption(id);
  else {
    await page.goto(`/app?eventId=${encodeURIComponent(id)}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible({ timeout: 15_000 });
  }
}
