import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

export async function memoryEvidence(
  page: Page,
  directory: string | undefined,
  name: string,
) {
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `${directory}/${name}-${width}.png`,
      fullPage: true,
    });
  }
}
