import { expect, test, type Page } from '@playwright/test';
import { openParticipantPortal } from './support/participant-login.js';
import { openParticipantSection } from './support/portal-navigation.js';

const sections = [
  'overview',
  'entry',
  'documents',
  'payment',
  'settings',
] as const;

async function bar(page: Page) {
  return page.evaluate(() => {
    const rect = (selector: string) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, left: box.left };
    };
    return {
      header: rect('.nb-participant-header'),
      tabs: rect('.nb-participant-tabs'),
      bar: rect('.nb-participant-bar'),
    };
  });
}

test('participant header and tabs stay put while the page scrolls at every viewport', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  // Own seeded participant (participant-area: Paul Hagedorn, participant-layout: Thomas Berger);
  // no other spec opens or mails Eva Schneider.
  await openParticipantPortal(
    page,
    request,
    'eva.schneider.008@example.org',
    'Hallo Eva',
  );
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const section of sections) {
      await openParticipantSection(page, section);
      // The greeting shows before the entry data arrives; the tab bar renders with it. Measure
      // only after it is in the DOM (it stays attached but hidden on phones).
      await expect(page.locator('.nb-participant-tabs')).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      // Make every page scrollable regardless of how short its content is.
      await page.evaluate(() => {
        document.querySelector('#sticky-spacer')?.remove();
        const spacer = document.createElement('div');
        spacer.id = 'sticky-spacer';
        spacer.style.height = '2400px';
        document.querySelector('.nb-participant-main')?.append(spacer);
        window.scrollTo(0, 0);
      });
      const before = await bar(page);
      expect(before.bar!.top).toBe(0);
      expect(before.header!.top).toBe(0);
      if (width > 700) expect(before.tabs!.top).toBe(before.header!.bottom);
      else expect(before.tabs!.bottom).toBe(0); // display: none on phones

      await page.mouse.move(width / 2, 400);
      await page.mouse.wheel(0, 900);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(300);
      const after = await bar(page);
      expect(after).toEqual(before);
      if (process.env.NENNBOX_STICKY_EVIDENCE) {
        await page.evaluate(() => window.scrollTo(0, 420));
        await page.screenshot({
          path:
            process.env.NENNBOX_STICKY_EVIDENCE +
            '/' +
            section +
            '-' +
            width +
            '.png',
          animations: 'disabled',
        });
      }

      // The bar really is on top where it is drawn, not covered by content.
      const topmost = await page.evaluate(() => {
        const header = document.querySelector('.nb-participant-header')!;
        const box = header.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + 4, box.top + 4);
        return header.contains(hit);
      });
      expect(topmost).toBe(true);

      // One scroll container: the document. No inner scroller, no sideways page scroll.
      const scrollers = await page.evaluate(() => {
        const inner = [...document.querySelectorAll('.nb-participant *')]
          .filter((node) => {
            const style = getComputedStyle(node);
            return (
              /(auto|scroll)/.test(style.overflowY) &&
              node.scrollHeight > node.clientHeight + 1
            );
          })
          .map((node) => node.className);
        const root = document.scrollingElement!;
        return {
          inner,
          rootScrolls: root.scrollHeight > root.clientHeight,
          sideways: root.scrollWidth > root.clientWidth,
          overscroll: getComputedStyle(document.documentElement)
            .overscrollBehaviorY,
        };
      });
      expect(scrollers.inner).toEqual([]);
      expect(scrollers.rootScrolls).toBe(true);
      expect(scrollers.sideways).toBe(false);
      expect(scrollers.overscroll).toBe('none');

      // Anchor and focus jumps land below the bar, not behind it.
      const jump = await page.evaluate(
        ([width, section]) => {
          const heading = [
            ...document.querySelectorAll<HTMLElement>(
              '.nb-participant-main h1',
            ),
          ].find((node) => node.getClientRects().length > 0)!;
          window.scrollTo(0, 1500);
          heading.scrollIntoView({ block: 'start' });
          const bar = document.querySelector('.nb-participant-bar')!;
          return {
            where: width + ' ' + section,
            scrollPadding: getComputedStyle(document.documentElement)
              .scrollPaddingTop,
            headingTop: heading.getBoundingClientRect().top,
            barBottom: bar.getBoundingClientRect().bottom,
          };
        },
        [width, section] as const,
      );
      expect(
        jump.headingTop,
        jump.where + ' scroll-padding-top ' + jump.scrollPadding,
      ).toBeGreaterThanOrEqual(jump.barBottom - 1);
    }
  }
});
