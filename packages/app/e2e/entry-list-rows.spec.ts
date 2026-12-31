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
  vehicleClipped: boolean;
  vehicleText: string;
};

/**
 * Shared seed data does not reliably carry warnings or double starters (other specs change
 * entries), so the list response gets them added: rows 0 and 1 have a warning and a double
 * starter, row 2 a passenger hint, row 3 only a warning, the others neither.
 */
async function withHintedRows(page: Page) {
  const warned: string[] = [];
  await page.route(/\/admin\/entries(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as {
      items: {
        id: string;
        adminDetails?: { vehicle: { model: string } };
        statusProjection?: { hints: Record<string, unknown>[] };
      }[];
    };
    warned.length = 0;
    // Other specs change the shared event; pad to a fixed number of rows so the grid is comparable.
    while (json.items.length < 6)
      json.items.push({
        ...structuredClone(json.items[0]!),
        id: crypto.randomUUID(),
      });
    json.items.forEach((item, index) => {
      // A very long vehicle name is the one case that may end in an ellipsis.
      if (index === 4 && item.adminDetails)
        item.adminDetails.vehicle.model =
          'Giulia Sprint GTV 2000 Competizione Gruppo 4 Berlinetta Corsa';
      if (index === 0 || index === 1 || index === 3) warned.push(item.id);
      if (index <= 2) item.statusProjection ??= { hints: [] };
      // A passenger hint on an unwarned row: the one hint that is still shown in the line.
      if (index === 2)
        item.statusProjection!.hints = [{ key: 'passenger', present: true }];
      if (index > 1) return;
      item.statusProjection!.hints = [
        {
          key: 'double_starter',
          present: true,
          relatedEntries: [
            { entryId: crypto.randomUUID(), startNumber: String(60 + index) },
          ],
        },
      ];
    });
    await route.fulfill({ response, json });
  });
  await page.route(/\/admin\/events\/[^/]+\/workbasket$/, async (route) => {
    // The warnings read may overtake the list read; its ids are known once the list arrived.
    for (let wait = 0; wait < 100 && !warned.length; wait++)
      await new Promise((resolve) => setTimeout(resolve, 50));
    await route.fulfill({
      json: {
        tasks: warned.map((entryId) => ({
          ruleId: 'double-starter',
          entryId,
          classId: crypto.randomUUID(),
          reason: 'Dieselbe Person ist mehrfach genannt',
          fields: ['firstName'],
          severity: 'warning',
        })),
      },
    });
  });
}

async function openList(page: Page, width: number) {
  await withHintedRows(page);
  await page.setViewportSize({ width, height: 900 });
  await signInAsAdmin(page);
  const event = page.getByRole('combobox', { name: 'Veranstaltung' });
  // Bootstrap may still be loading: never silently keep another event selected.
  await expect(event).toBeVisible();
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
      const vehicle = row.querySelector<HTMLElement>(
        '.nb-entry-list-meta small',
      )!;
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
        // The number-and-vehicle line is never shortened for a hint.
        vehicleClipped: vehicle.scrollWidth > vehicle.clientWidth,
        vehicleText: vehicle.textContent ?? '',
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
      // Number and vehicle stay complete next to the warning marker and any hint.
      if (!row.vehicleText.includes('Competizione'))
        expect(row.vehicleClipped, `${row.name}: ${row.vehicleText}`).toBe(
          false,
        );
    }
    // The long name stays on its single line instead of opening a third one.
    expect(rows.some((row) => row.vehicleClipped)).toBe(true);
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
