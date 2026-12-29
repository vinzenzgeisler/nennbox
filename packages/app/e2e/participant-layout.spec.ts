import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { openParticipantSection } from './support/portal-navigation.js';

async function openPortal(page: Page, request: APIRequestContext) {
  // Own seeded participant: participant-area.spec.ts signs in as Paul Hagedorn
  // in the same run, and one address gets only one access mail per cooldown.
  const email = 'thomas.berger.002@example.org';
  const mailpit = process.env.NENNBOX_MAILPIT_URL ?? 'http://localhost:8025';
  const search =
    mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + email);
  const previous = await (await request.get(search)).json();
  const seen = new Set(
    (previous.messages ?? []).map((message: { ID: string }) => message.ID),
  );
  await page.goto('/events/historischer-bergpreis-2027/my-entry');
  await page.getByLabel('E-Mail-Adresse', { exact: true }).fill(email);
  await page
    .getByRole('button', { name: 'Link per E-Mail erhalten', exact: true })
    .click();
  await expect(page.getByText('Bitte prüfe dein Postfach')).toBeVisible();
  let link = '';
  await expect
    .poll(
      async () => {
        const list = await (
          await request.get(
            mailpit +
              '/api/v1/search?query=' +
              encodeURIComponent('to:' + email),
          )
        ).json();
        for (const message of list.messages ?? []) {
          if (seen.has(message.ID)) continue;
          const mail = await (
            await request.get(mailpit + '/api/v1/message/' + message.ID)
          ).json();
          const candidate = (mail.Text as string | undefined)?.match(
            /https?:\/\/[^\s"<>]*my-entry[^\s"<>]*token=[^\s"<>]*/,
          )?.[0];
          if (candidate) {
            link = candidate;
            return true;
          }
        }
        return false;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  await page.goto(link);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Hallo Thomas', exact: true }),
  ).toBeVisible();
}

test('participant shell edges and overview cards share one grid at every viewport', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await openPortal(page, request);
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
