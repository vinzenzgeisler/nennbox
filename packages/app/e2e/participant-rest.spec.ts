import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

const evidence = process.env.PORTAL_SCREENSHOT_DIR;
const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

test('office queue shows batched requested fields, opens decisions and refreshes to empty on desktop/mobile', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const ids: string[] = [];
  try {
    // Real, tenant/event-scoped requests, not intercepted responses. Existing seed rows
    // are never changed: decisions reject these test-owned requests.
    const { rows } = await pool.query(
      "SELECT e.id,e.organization_id,e.event_id FROM entry e JOIN event ev ON ev.id=e.event_id WHERE ev.slug='historischer-bergpreis-2027' AND e.deleted_at IS NULL ORDER BY e.id LIMIT 2",
    );
    expect(rows).toHaveLength(2);
    for (const [index, entry] of rows.entries()) {
      for (const field of index === 0 ? ['model', 'phone'] : ['make']) {
        const inserted = await pool.query(
          "INSERT INTO entry_change_request(organization_id,event_id,entry_id,field_key,old_value,new_value,requested_by) VALUES($1,$2,$3,$4,$5,$6,'approval-e2e') RETURNING id",
          [
            entry.organization_id,
            entry.event_id,
            entry.id,
            field,
            JSON.stringify('Bisher'),
            JSON.stringify('Beantragt'),
          ],
        );
        ids.push(inserted.rows[0].id);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAsAdmin(page);
    await page
      .getByRole('combobox', { name: 'Veranstaltung' })
      .selectOption({ label: 'Historischer Bergpreis 2027' });
    const detailLoads: string[] = [];
    page.on('request', (req) => {
      if (/\/admin\/entries\/[^/]+\/changes(?:\?|$)/.test(req.url()))
        detailLoads.push(req.url());
    });
    await page.getByRole('tab', { name: 'Änderungswünsche' }).click();
    const queue = page.getByRole('region', {
      name: 'Änderungswünsche freigeben',
    });
    if (evidence) mkdirSync(evidence, { recursive: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await expect(queue).toBeVisible();
      await expect(
        queue.getByText('Beantragt: Modell, Telefon', { exact: false }),
      ).toBeVisible();
      await expect(
        queue.getByText('Beantragt: Marke', { exact: false }),
      ).toBeVisible();
      await expect(queue.getByText(/wird geladen|werden geladen/)).toHaveCount(
        0,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (width === 390) {
        await expect(
          queue.getByRole('button', { name: 'Mehr', exact: true }),
        ).toHaveCount(0);
        // Keyboard and screenreader counterpart to swipe and long press (#316, #329):
        // in the a11y tree on every row, visually hidden until it has focus.
        const moreButtons = queue.getByRole('button', {
          name: /Weitere Aktionen für/,
        });
        await expect(moreButtons).toHaveCount(2);
        for (const button of await moreButtons.all()) {
          const hiddenBox = (await button.boundingBox())!;
          expect(hiddenBox.width).toBeLessThanOrEqual(1);
          expect(hiddenBox.height).toBeLessThanOrEqual(1);
          expect(
            await button.evaluate((el) => getComputedStyle(el).clipPath),
          ).toBe('inset(50%)');
        }
        const firstMore = moreButtons.first();
        await firstMore.evaluate((el: HTMLElement) => {
          el.focus();
        });
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await expect(firstMore).toBeFocused();
        await expect(firstMore).toBeVisible();
        const focusedBox = (await firstMore.boundingBox())!;
        expect(focusedBox.width).toBeGreaterThanOrEqual(44);
        expect(focusedBox.height).toBeGreaterThanOrEqual(44);
        expect(
          await firstMore.evaluate((el) => getComputedStyle(el).clipPath),
        ).toBe('none');
        const mainBox = (await queue
          .locator('.nb-mrow-main')
          .first()
          .boundingBox())!;
        expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(focusedBox.x);
        expect(focusedBox.x + focusedBox.width).toBeLessThanOrEqual(390);
        if (evidence)
          await page.screenshot({
            path: `${evidence}/approvals-390-focus.png`,
            fullPage: true,
          });
        await page.keyboard.press('Enter');
        const rowSheet = page.getByRole('dialog', { name: /Aktionen für/ });
        await expect(rowSheet).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(rowSheet).toHaveCount(0);
        await expect(firstMore).toBeFocused();
        await firstMore.evaluate((el: HTMLElement) => el.blur());
        const blurredBox = (await firstMore.boundingBox())!;
        expect(blurredBox.width).toBeLessThanOrEqual(1);
        expect(blurredBox.height).toBeLessThanOrEqual(1);
        await expect(queue.locator('.nb-mrow-missing')).toHaveCount(0);
        await expect(queue.locator('.nb-mrow-requested').first()).toContainText(
          'Beantragt:',
        );
      }
      if (evidence) {
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({
          path: `${evidence}/approvals-${width}.png`,
          fullPage: true,
        });
      }
    }
    expect(detailLoads).toHaveLength(0);
    await queue.locator('[data-entry-action]').first().click();
    const detail = page.getByRole('region', {
      name: 'Nennung im Detail',
      exact: true,
    });
    await expect(detail).toBeVisible();
    await detail
      .getByRole('button', { name: /Änderungsanfrage ·/ })
      .first()
      .click();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('button', { name: 'Übernehmen', exact: true }),
    ).toBeVisible();
    // Reject through the same decision API; reload exercises the canonical queue read.
    const headers = await adminApiHeaders(page.context());
    for (const id of ids) {
      const result = await request.post(
        `${api}/admin/entry-changes/${id}/decision`,
        {
          headers,
          data: { decision: 'reject', reason: 'E2E-Test abgeschlossen' },
        },
      );
      expect(result.status()).toBe(200);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/app?pendingChanges=true');
    await page
      .getByRole('combobox', { name: 'Veranstaltung' })
      .selectOption({ label: 'Historischer Bergpreis 2027' });
    await page.getByRole('tab', { name: 'Änderungswünsche' }).click();
    if (evidence) mkdirSync(evidence, { recursive: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await expect(
        queue.getByText('Keine offenen Änderungswünsche.', { exact: true }),
      ).toBeVisible();
      if (evidence)
        await page.screenshot({
          path: `${evidence}/approvals-empty-${width}.png`,
          fullPage: true,
        });
    }
  } finally {
    if (ids.length)
      await pool.query(
        'DELETE FROM entry_change_request WHERE id=ANY($1::uuid[])',
        [ids],
      );
    await pool.end();
  }
});
