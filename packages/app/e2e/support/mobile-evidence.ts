import { expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
export async function shot(page: Page, name: string) {
  if (!evidence) return;
  mkdirSync(evidence, { recursive: true });
  await page.waitForTimeout(500); // let a sheet finish sliding in
  await page.screenshot({ path: `${evidence}/mobile2-${name}-390.png` });
}

export const noSideScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

/** Thumb zone: the lower half of the screen, above the tab bar. */
export const inThumbZone = async (page: Page, name: string) => {
  const box = (await page
    .getByRole('button', { name, exact: true })
    .boundingBox())!;
  expect(box.y).toBeGreaterThan(844 / 2);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  expect(box.height).toBeGreaterThanOrEqual(44);
};
