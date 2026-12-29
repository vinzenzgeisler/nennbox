import { expect, test, type Page } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

// #417: the settings sub-menu unfolds inside the one menu; clicking it moves only the content area.
const pageOverflow = (page: Page) =>
  page.evaluate(() => {
    const root = document.scrollingElement!;
    return root.scrollHeight - root.clientHeight;
  });
const pageScrollTop = (page: Page) =>
  page.evaluate(() => document.scrollingElement!.scrollTop);

test('settings sub-menu unfolds in place and scrolls only the content area', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 800 });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Eckdaten & Klassen');
  const menus = page.getByRole('navigation', { name: 'Abschnittsnavigation' });
  await expect(menus, 'one menu, no second one').toHaveCount(1);
  const parent = menus.getByRole('link', {
    name: 'Eckdaten & Klassen',
    exact: true,
  });
  await expect(parent).toHaveAttribute('aria-current', 'true');
  const toggle = menus.getByRole('button', {
    name: 'Eckdaten & Klassen',
    exact: true,
  });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const child = menus.getByRole('link', { name: 'Veranstalter und Zahlung' });
  await expect(child).toBeVisible();
  await expect(menus.getByRole('link', { name: 'Formular' })).toBeVisible();

  const main = page.locator('.nb-admin-workspace-main');
  const before = (await menus.boundingBox())!;
  await child.click();
  await expect(child).toHaveAttribute('aria-current', 'true');
  await expect(parent).toHaveAttribute('aria-current', 'true');
  await expect
    .poll(() => main.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  const after = (await menus.boundingBox())!;
  expect(after, 'menu does not move').toEqual(before);
  expect(await pageScrollTop(page), 'document stays at the top').toBe(0);
  expect(
    await pageOverflow(page),
    'the page never scrolls',
  ).toBeLessThanOrEqual(0);
  await expect(child, 'focus stays in the menu').toBeFocused();

  // Every further sub-item moves only the content area; the menu keeps position and height.
  for (const name of ['Veranstaltung', 'Anreise und Fahrerlager']) {
    await menus.getByRole('link', { name, exact: true }).click();
    expect(await menus.boundingBox(), `menu stable after ${name}`).toEqual(
      before,
    );
    expect(await pageScrollTop(page)).toBe(0);
  }
  const url = page.url();

  // Keyboard: arrows walk the visible links, left/right fold the group, aria-expanded follows.
  await parent.focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    menus.getByRole('link', { name: 'Veranstaltung', exact: true }),
  ).toBeFocused();
  await parent.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(child).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(child).toBeVisible();

  expect(page.url(), 'a sub-item click keeps the page URL').toBe(url);

  // Switching to another settings page: the menu stays put and settles on its final height.
  await menus
    .getByRole('link', { name: 'Nennungsablauf', exact: true })
    .click();
  await expect(
    menus.getByRole('link', { name: 'Nennungsablauf', exact: true }),
  ).toHaveAttribute('aria-current', 'true');
  let last = -1;
  await expect
    .poll(async () => {
      const box = (await menus.boundingBox())!;
      const settled = box.height === last;
      last = box.height;
      return settled && box.y === before.y;
    })
    .toBe(true);
  expect(await pageScrollTop(page), 'document stays at the top').toBe(0);
  await page.goBack();
  await expect(menus).toBeVisible();

  // The way back: the breadcrumb leads to the overview, no extra menu entry needed.
  await expect(page.getByText('Alle Einstellungen')).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Brotkrümel' })
    .getByRole('link', { name: 'Einstellungen', exact: true })
    .click();
  await expect(
    page.getByLabel('Einstellungen durchsuchen', { exact: true }),
  ).toBeVisible();
});
