import { expect, test, type Page } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry } from './support/settings.js';
import { openTab } from './support/phone.js';

// #414: one viewport-high shell, a static navigation, overlays above sticky list heads.
const views = ['Nennungen', 'Nachrichten', 'Zahlungen'] as const;

const pageScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.scrollingElement!;
    return {
      vertical: root.scrollHeight - root.clientHeight,
      horizontal: root.scrollWidth - root.clientWidth,
    };
  });

// The menu renders in a portal outside the shell: it keeps its own surface and stays on top.
async function expectMenuOnTop(page: Page, view: string) {
  await page.locator('.nb-user-button[title="Profilmenü"]').click();
  const menu = page.getByRole('menu', { name: 'Profilmenü' });
  await expect(menu).toBeVisible();
  const style = await menu.evaluate((element) => {
    const css = getComputedStyle(element);
    return {
      background: css.backgroundColor,
      shadow: css.boxShadow,
      radius: css.borderRadius,
      border: css.borderTopWidth,
    };
  });
  expect(style.background, `${view}: menu surface`).not.toMatch(
    /^rgba\(.*, 0\)$|^transparent$/,
  );
  expect(style.shadow, `${view}: menu shadow`).not.toBe('none');
  expect(style.radius, `${view}: menu radius`).not.toBe('0px');
  expect(style.border, `${view}: menu border`).toBe('1px');
  const box = (await menu.boundingBox())!;
  const points = [
    [0.1, 0.05],
    [0.9, 0.05],
    [0.5, 0.3],
    [0.1, 0.5],
    [0.9, 0.5],
    [0.5, 0.7],
    [0.1, 0.95],
    [0.9, 0.95],
  ];
  for (const [x, y] of points) {
    const covered = await menu.evaluate(
      (element, [px, py, left, top, width, height]) =>
        element.contains(
          document.elementFromPoint(left! + width! * px!, top! + height! * py!),
        ),
      [x, y, box.x, box.y, box.width, box.height],
    );
    expect(covered, `${view}: menu on top at ${x}/${y}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
}

test('profile menu keeps its surface and covers sticky list heads in every main view', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  for (const view of views) {
    await page
      .locator('.nb-admin-nav')
      .getByRole('button', { name: new RegExp(`^${view}`) })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: view, exact: true }),
    ).toBeVisible();
    // Entering views animate in; the settled page must fit the viewport in both directions.
    await expect
      .poll(() => pageScrolls(page), {
        message: `${view}: page fits the viewport`,
      })
      .toEqual({ vertical: 0, horizontal: 0 });
    await expectMenuOnTop(page, view);
  }
  await openProfileEntry(page, 'Einstellungen');
  await expectMenuOnTop(page, 'Einstellungen');
});

test('settings navigation stays put while only the content scrolls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await signInAsAdmin(page);
  await openProfileEntry(page, 'Einstellungen');
  const navigation = page.getByRole('navigation', {
    name: 'Abschnittsnavigation',
  });
  await expect(navigation).toBeVisible();
  const main = page.locator('.nb-admin-workspace-main');
  const before = (await navigation.boundingBox())!;
  const scrolled = await main.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    return element.scrollTop;
  });
  expect(scrolled).toBeGreaterThan(0);
  await expect
    .poll(async () => (await navigation.boundingBox())!.y)
    .toBe(before.y);
  expect((await pageScrolls(page)).vertical).toBeLessThanOrEqual(0);
});

test('phone shell never wobbles sideways', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'de-DE',
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await signInAsAdmin(page);
  for (const view of ['Nachrichten', 'Zahlungen']) {
    await openTab(page, view);
    await expect(
      page.getByRole('heading', { level: 1, name: view, exact: true }),
    ).toBeVisible();
    const scrolls = await pageScrolls(page);
    expect(scrolls.horizontal, `${view}: no sideways wobble`).toBe(0);
  }
  await context.close();
});
