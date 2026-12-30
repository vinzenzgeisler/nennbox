import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { openParticipantPortal } from './support/participant-login.js';
import { openParticipantSection } from './support/portal-navigation.js';

test('participant shell edges and overview cards share one grid at every viewport', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await openParticipantPortal(
    page,
    request,
    'thomas.berger.002@example.org',
    'Hallo Thomas',
  );
  const shots = process.env.NENNBOX_LAYOUT_EVIDENCE;
  if (shots) await mkdir(shots, { recursive: true });
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const section of [
      'overview',
      'entry',
      'documents',
      'payment',
      'settings',
    ] as const) {
      await openParticipantSection(page, section);
      await page.evaluate(() => document.fonts.ready);
      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => {
          const node = [...document.querySelectorAll(selector)].find(
            (element) => element.getClientRects().length > 0,
          );
          const box = (node ??
            document.querySelector(selector))!.getBoundingClientRect();
          return {
            left: box.left,
            right: box.right,
            top: box.top,
            height: box.height,
          };
        };
        return {
          logo: rect('.nb-participant-brand'),
          header: rect('.nb-participant-header-inner'),
          tools: rect('.nb-participant-tools'),
          main: rect('.nb-participant-main'),
          heading: rect('.nb-participant-heading'),
          footer: rect('.nb-participant-footer'),
          tab: rect('.nb-participant-tabs > a'),
          tabs: rect('.nb-participant-tabs'),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      expect(geometry.overflow, section + ' overflow at ' + width).toBe(false);
      for (const edge of ['left', 'right'] as const) {
        expect(geometry.header[edge]).toBeCloseTo(geometry.main[edge], 0);
        expect(geometry.footer[edge]).toBeCloseTo(geometry.main[edge], 0);
        expect(geometry.heading[edge]).toBeCloseTo(geometry.main[edge], 0);
      }
      expect(geometry.logo.left).toBeCloseTo(geometry.main.left, 0);
      expect(geometry.tools.right).toBeCloseTo(geometry.main.right, 0);
      const tabs = page.locator('.nb-participant-tabs');
      const cards = page.locator(
        '.nb-participant-card-grid > .nb-participant-card',
      );
      if (width > 700) {
        await expect(tabs).toBeVisible();
        expect(geometry.tab.left).toBeCloseTo(geometry.main.left, 0);
        expect(geometry.tabs.right).toBeCloseTo(geometry.main.right, 0);
        if (section === 'overview') {
          await expect(cards).toHaveCount(2);
          const boxes = await cards.evaluateAll((nodes) =>
            nodes.map((node) => {
              const box = node.getBoundingClientRect();
              return {
                top: box.top,
                height: box.height,
                left: box.left,
                right: box.right,
                padding: getComputedStyle(node).padding,
              };
            }),
          );
          expect(boxes[0]!.top).toBeCloseTo(boxes[1]!.top, 0);
          expect(boxes[0]!.height).toBeCloseTo(boxes[1]!.height, 0);
          expect(boxes[0]!.padding).toBe(boxes[1]!.padding);
          expect(boxes[0]!.left).toBeCloseTo(geometry.main.left, 0);
          expect(boxes[1]!.right).toBeCloseTo(geometry.main.right, 0);
        }
      } else {
        await expect(tabs).toBeHidden();
        if (section === 'overview') {
          await expect(cards.first()).toBeHidden();
          await expect(
            page.locator('.nb-participant-links.is-mobile-only'),
          ).toBeVisible();
        }
      }
      if (shots)
        await page.screenshot({
          path: shots + '/' + section + '-' + width + '.png',
          fullPage: true,
          animations: 'disabled',
        });
    }
  }
});
