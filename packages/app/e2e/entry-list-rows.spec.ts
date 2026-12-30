import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

type RowGeometry = {
  name: string;
  height: number;
  topGap: number;
  bottomGap: number;
  textHeight: number;
  textOffset: number;
  flagLeft: number | null;
  flagOffset: number | null;
  hasHint: boolean;
};

async function openList(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await signInAsAdmin(page);
  const event = page.getByRole('combobox', { name: 'Veranstaltung' });
  if (await event.isVisible())
    await event.selectOption({ label: 'Historischer Bergpreis 2027' });
  await expect(page.locator('.nb-entry-list-row').first()).toBeVisible();
  // Warnings load after the rows; wait until they are in so the grid is final.
  await expect(
    page.locator('.nb-entry-list-flag .nb-hint').first(),
  ).toBeVisible();
}

function measure(page: Page): Promise<RowGeometry[]> {
  return page.locator('.nb-entry-list-row').evaluateAll((rows) =>
    rows.map((row) => {
      const box = row.getBoundingClientRect();
      const thumb = row
        .querySelector('.nb-entry-list-person img, .nb-entry-list-image-empty')!
        .getBoundingClientRect();
      const text = row
        .querySelector('.nb-entry-list-text')!
        .getBoundingClientRect();
      const cell = row.querySelector('td[data-column="person"]')!;
      const flag = row.querySelector('.nb-entry-list-flag .nb-hint');
      const flagBox = flag?.getBoundingClientRect();
      return {
        name: row.querySelector('strong')?.textContent ?? '',
        height: box.height,
        topGap: thumb.top - box.top,
        bottomGap: box.bottom - thumb.bottom,
        textHeight: text.height,
        textOffset: text.top + text.height / 2 - (thumb.top + thumb.height / 2),
        flagLeft: flagBox
          ? flagBox.right - cell.getBoundingClientRect().right
          : null,
        flagOffset: flagBox
          ? flagBox.top + flagBox.height / 2 - (thumb.top + thumb.height / 2)
          : null,
        hasHint: !!row.querySelector('.nb-entry-list-meta .nb-hint'),
      };
    }),
  );
}

for (const width of [1440, 1024]) {
  test(`entry rows share one grid with and without hints at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openList(page, width);
    const rows = await measure(page);
    const flagged = rows.filter((row) => row.flagLeft !== null);
    expect(flagged.length).toBeGreaterThan(0);
    expect(rows.some((row) => row.flagLeft === null && !row.hasHint)).toBe(
      true,
    );
    expect(rows.some((row) => row.hasHint)).toBe(true);
    for (const row of rows) {
      // Image sits centred between the separators, the text block centred on the image.
      expect(
        Math.abs(row.topGap - row.bottomGap),
        row.name,
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(row.textOffset), row.name).toBeLessThanOrEqual(1);
      // No third text line: the block is as tall as the image, and so is every row.
      expect(row.textHeight, row.name).toBeLessThanOrEqual(41);
      expect(row.height, row.name).toBeCloseTo(rows[0]!.height, 0);
    }
    for (const row of flagged) {
      // The warning marker keeps its slot at the cell edge and the image's centre line.
      expect(Math.abs(row.flagOffset!), row.name).toBeLessThanOrEqual(1);
      expect(row.flagLeft, row.name).toBeCloseTo(flagged[0]!.flagLeft!, 0);
    }
    const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
    if (evidence) {
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/rows-${width}.png` });
    }
  });
}

test('keyboard focus frames the whole row, not only the text button', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openList(page, 1440);
  const row = page.locator('.nb-entry-list-row').nth(2);
  await row.locator('.nb-entry-list-open').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const frame = await row.evaluate((element) => {
    const text = element.querySelector('.nb-entry-list-open')!;
    const first = element.querySelector('td:first-child')!;
    const last = element.querySelector('td:last-child')!;
    return {
      textOutline: getComputedStyle(text).outlineStyle,
      first: getComputedStyle(first).boxShadow,
      last: getComputedStyle(last).boxShadow,
    };
  });
  expect(frame.textOutline).toBe('none');
  expect(frame.first).not.toBe('none');
  expect(frame.last).not.toBe('none');
});
