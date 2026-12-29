import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const evidence = process.env.ENTRY_CHANGE_REQUEST_EVIDENCE;

test.use({ reducedMotion: 'reduce' });

test('pending change-request rows are decided inside missing on desktop and phone, with audit history', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const ids: string[] = [];
  let originalMake: string | undefined;
  let entryId: string | undefined;
  await signInAsAdmin(page);
  const headers = await adminApiHeaders(page.context());
  try {
    const { rows } = await pool.query(
      "SELECT e.id,e.organization_id,e.event_id FROM entry e JOIN event ev ON ev.id=e.event_id WHERE ev.slug='historischer-bergpreis-2027' AND e.deleted_at IS NULL ORDER BY e.id LIMIT 1 OFFSET 2",
    );
    expect(rows).toHaveLength(1);
    const entry = rows[0];
    entryId = entry.id;
    const before = await request.get(`${api}/admin/entries/${entry.id}`, {
      headers,
    });
    expect(before.status()).toBe(200);
    const vehicle = (await before.json()).adminDetails.vehicle;
    originalMake = vehicle.make;
    for (const [field, oldValue, newValue] of [
      ['make', vehicle.make, 'Lane418 Marke'],
      ['model', vehicle.model, 'Lane418 Modell'],
    ]) {
      const inserted = await pool.query(
        "INSERT INTO entry_change_request(organization_id,event_id,entry_id,field_key,old_value,new_value,requested_by) VALUES($1,$2,$3,$4,$5,$6,'lane418-e2e') RETURNING id",
        [
          entry.organization_id,
          entry.event_id,
          entry.id,
          field,
          JSON.stringify(oldValue),
          JSON.stringify(newValue),
        ],
      );
      ids.push(inserted.rows[0].id);
    }
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(
      `/app/events/historischer-bergpreis-2027/entries/${entry.id}`,
    );
    const detail = page.getByRole('region', {
      name: 'Nennung im Detail',
      exact: true,
    });
    const missing = detail.locator('.nb-entry-desktop-missing');
    await expect(
      missing.getByRole('button', { name: /Änderungsanfrage ·/ }),
    ).toHaveCount(2);
    await expect(missing).toContainText('2 offene Änderungsanfragen');
    await expect(
      detail.getByRole('heading', { name: /^Änderungsanfragen/ }),
    ).toHaveCount(0);
    if (evidence) {
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({
        path: `${evidence}/desktop-row.jpg`,
        type: 'jpeg',
        quality: 80,
      });
    }
    await missing
      .getByRole('button', { name: /Änderungsanfrage · Marke/ })
      .click();
    const sheet = page.getByRole('dialog', {
      name: 'Änderungsanfrage · Marke',
      exact: true,
    });
    await expect(sheet).toContainText('Bisher');
    await expect(sheet).toContainText('Beantragt');
    await expect(sheet).toContainText('Lane418 Marke');
    if (evidence)
      await page.screenshot({
        path: `${evidence}/desktop-open.jpg`,
        type: 'jpeg',
        quality: 80,
      });
    await sheet
      .getByRole('button', { name: 'Übernehmen', exact: true })
      .click();
    await expect(sheet).toHaveCount(0);
    await expect(
      missing.getByRole('button', { name: /Änderungsanfrage ·/ }),
    ).toHaveCount(1);
    await expect(missing).not.toContainText('2 offene');
    await expect(detail).toContainText('Lane418 Marke');
    await page.setViewportSize({ width: 390, height: 844 });
    const phoneMissing = detail.locator('.nb-mmissing');
    await expect(
      phoneMissing.getByRole('button', {
        name: 'Änderungsanfrage · Modell',
        exact: true,
      }),
    ).toBeVisible();
    if (evidence)
      await page.screenshot({
        path: `${evidence}/phone-row.jpg`,
        type: 'jpeg',
        quality: 80,
      });
    await phoneMissing
      .getByRole('button', { name: 'Änderungsanfrage · Modell', exact: true })
      .click();
    const phoneSheet = page.getByRole('dialog', {
      name: 'Änderungsanfrage · Modell',
      exact: true,
    });
    await expect(phoneSheet).toContainText('Lane418 Modell');
    if (evidence)
      await page.screenshot({
        path: `${evidence}/phone-open.jpg`,
        type: 'jpeg',
        quality: 80,
      });
    await phoneSheet
      .getByRole('button', { name: 'Ablehnen', exact: true })
      .click();
    const reject = page.getByRole('dialog', {
      name: 'Modell: Änderung ablehnen',
      exact: true,
    });
    await reject
      .getByLabel('Begründung (erforderlich)')
      .fill('Modell bleibt laut Wagenpass unverändert');
    await reject
      .getByRole('button', { name: 'Änderung ablehnen', exact: true })
      .click();
    await expect(reject).toHaveCount(0);
    await expect(
      phoneMissing.getByRole('button', { name: /Änderungsanfrage ·/ }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await detail.getByRole('tab', { name: 'Verlauf', exact: true }).click();
    await expect(
      detail
        .getByRole('tabpanel', { name: 'Verlauf' })
        .getByText('Änderung übernommen: Hersteller', { exact: true }),
    ).toBeVisible();
    await expect(
      detail
        .getByRole('tabpanel', { name: 'Verlauf' })
        .getByText('Änderung abgelehnt: Modell', { exact: true }),
    ).toBeVisible();
    await expect(detail).toContainText(
      'Modell bleibt laut Wagenpass unverändert',
    );
    const states = await pool.query(
      'SELECT status FROM entry_change_request WHERE id=ANY($1::uuid[]) ORDER BY field_key',
      [ids],
    );
    expect(states.rows.map((row) => row.status)).toEqual([
      'accepted',
      'rejected',
    ]);
  } finally {
    if (entryId && originalMake !== undefined) {
      const restored = await request.patch(
        `${api}/admin/entries/${entryId}/vehicle`,
        { headers, data: { make: originalMake } },
      );
      expect(restored.ok(), await restored.text()).toBe(true);
    }
    if (ids.length)
      await pool.query(
        'DELETE FROM entry_change_request WHERE id=ANY($1::uuid[])',
        [ids],
      );
    await pool.end();
  }
});
