import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';

// #413: the row menu ends flush with the toolbar, the selection marker spans the whole row.
for (const width of [1440, 1024]) {
  test(`entry row menu and selection marker at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible();
    // Parallel specs create events; the default event is not stable, the seeded one is.
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    const row = page.locator('.nb-entry-list-row').nth(2);
    // Below 1100px a click opens the detail page instead of selecting the row.
    if (width > 1100) await row.locator('.nb-entry-list-open').click();
    await page.mouse.move(2, 2);
    const toolbar = (await page
      .getByRole('button', { name: 'Drucken', exact: true })
      .boundingBox())!;
    const trigger = row.locator('.nb-menu summary');
    const rowBox = (await row.boundingBox())!;
    const button = (await trigger.boundingBox())!;
    expect(
      button.x + button.width,
      'menu button ends at the toolbar edge',
    ).toBeCloseTo(toolbar.x + toolbar.width, 0);
    expect(
      Math.abs(button.y + button.height / 2 - (rowBox.y + rowBox.height / 2)),
      'menu button sits on the row centre',
    ).toBeLessThanOrEqual(2);
    // The marker is drawn on the first cell, which starts at the table edge.
    if (width > 1100) {
      const marker = await row
        .locator('td')
        .first()
        .evaluate((cell) => {
          const style = getComputedStyle(cell);
          return {
            shadow: style.boxShadow,
            left: cell.getBoundingClientRect().left,
            tableLeft: cell.closest('table')!.getBoundingClientRect().left,
          };
        });
      expect(marker.shadow).toContain('inset');
      expect(marker.left).toBeCloseTo(marker.tableLeft, 0);
    }
    await trigger.click();
    const menu = page.locator('.nb-menu[open] .nb-menu-disclosure');
    await expect(menu).toBeVisible();
    const popup = (await menu.boundingBox())!;
    expect(popup.x).toBeGreaterThanOrEqual(0);
    expect(popup.x + popup.width).toBeLessThanOrEqual(width);
    expect(popup.x + popup.width).toBeLessThanOrEqual(
      toolbar.x + toolbar.width + 1,
    );
  });
}
