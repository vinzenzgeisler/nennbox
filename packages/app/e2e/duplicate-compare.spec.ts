import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const evidence = process.env.DUPLICATE_COMPARE_EVIDENCE;
test.use({ reducedMotion: 'reduce' });
test('compares a duplicate pair, opens cancellation confirmation and permanently keeps both', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  let org: string | undefined;
  const entryIds: string[] = [],
    groupIds: string[] = [],
    vehicleIds: string[] = [];
  let personId: string | undefined;
  await signInAsAdmin(page);
  const headers = await adminApiHeaders(page.context());
  try {
    const {
      rows: [source],
    } = await pool.query(
      "SELECT e.*,ev.slug FROM entry e JOIN event ev ON ev.id=e.event_id WHERE ev.slug='historischer-bergpreis-2027' AND e.deleted_at IS NULL ORDER BY e.id LIMIT 1",
    );
    expect(source).toBeTruthy();
    org = source.organization_id;
    const {
      rows: [person],
    } = await pool.query(
      "INSERT INTO person(organization_id,first_name,last_name,date_of_birth,email) VALUES($1,'Lane419','Vergleich','1990-01-01',$2) RETURNING id",
      [org, 'lane419-' + crypto.randomUUID() + '@example.invalid'],
    );
    personId = person.id;
    for (const [make, model] of [
      ['NSU', 'TT'],
      ['BMW', '2002'],
    ]) {
      const {
        rows: [vehicle],
      } = await pool.query(
        'INSERT INTO vehicle(organization_id,make,model) VALUES($1,$2,$3) RETURNING id',
        [org, make, model],
      );
      vehicleIds.push(vehicle.id);
      const {
        rows: [group],
      } = await pool.query(
        'INSERT INTO registration_group(organization_id,event_id,person_id) VALUES($1,$2,$3) RETURNING id',
        [org, source.event_id, personId],
      );
      groupIds.push(group.id);
      const {
        rows: [entry],
      } = await pool.query(
        'INSERT INTO entry(organization_id,event_id,class_id,registration_group_id,driver_person_id,vehicle_id,orga_code,workflow_revision_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        [
          org,
          source.event_id,
          source.class_id,
          group.id,
          personId,
          vehicle.id,
          'LANE419-' + crypto.randomUUID(),
          source.workflow_revision_id,
        ],
      );
      entryIds.push(entry.id);
    }
    const route = (id: string) =>
      '/app/events/' + source.slug + '/entries/' + id;
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(route(entryIds[0]!));
    const detail = page.getByRole('region', {
      name: 'Nennung im Detail',
      exact: true,
    });
    const warning = detail.getByRole('button', {
      name: /Mögliche Doppelnennung/,
    });
    await expect(warning).toBeVisible();
    if (evidence) {
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({
        path: evidence + '/missing.jpg',
        type: 'jpeg',
        quality: 75,
      });
    }
    await warning.click();
    const compare = page.getByRole('dialog', {
      name: 'Mögliche Doppelnennung',
      exact: true,
    });
    await expect(compare.locator('.nb-record-comparison-column')).toHaveCount(
      2,
    );
    await expect(compare.locator('[data-different]')).not.toHaveCount(0);
    await expect(compare).toContainText('NSU');
    await expect(compare).toContainText('BMW');
    await expect(compare).toContainText('abweichend');
    if (evidence)
      await page.screenshot({
        path: evidence + '/desktop.jpg',
        type: 'jpeg',
        quality: 75,
      });
    await compare
      .getByRole('button', { name: 'Diese Nennung absagen', exact: true })
      .click();
    const confirmation = page.getByRole('dialog').filter({
      has: page.getByRole('button', { name: 'Status ändern', exact: true }),
    });
    await expect(confirmation).toBeVisible();
    await confirmation
      .getByRole('button', { name: 'Abbrechen', exact: true })
      .click();
    await page.setViewportSize({ width: 390, height: 844 });
    await warning.click();
    await expect(compare).toBeVisible();
    await expect(compare.locator('.nb-record-comparison-column')).toHaveCount(
      2,
    );
    await expect(compare).toContainText('NSU');
    await expect(compare).toContainText('BMW');
    const positions = await compare
      .locator('.nb-record-comparison-column')
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          x: node.getBoundingClientRect().x,
          y: node.getBoundingClientRect().y,
        })),
      );
    expect(positions[1]!.y).toBeGreaterThan(positions[0]!.y);
    expect(positions[1]!.x).toBe(positions[0]!.x);
    if (evidence)
      await page.screenshot({
        path: evidence + '/phone.jpg',
        type: 'jpeg',
        quality: 75,
      });
    await compare
      .getByRole('button', {
        name: 'Beide behalten (keine Doppelnennung)',
        exact: true,
      })
      .click();
    await expect(compare).toHaveCount(0);
    await expect(warning).toHaveCount(0);
    // The dialog closes before the decision is stored; a reload during the request aborts the
    // navigation (`net::ERR_ABORTED`). Wait until the API has the result, then open the entry.
    await expect
      .poll(async () => {
        const result = await request.get(
          api + '/admin/entries/' + entryIds[1],
          {
            headers,
          },
        );
        const body = await result.json();
        return body.statusProjection.hints.find(
          (hint: { key: string }) => hint.key === 'double_starter',
        )?.present;
      })
      .toBe(false);
    await page.goto(route(entryIds[1]!));
    await expect(detail).toBeVisible();
    await expect(
      detail.getByRole('button', { name: /Mögliche Doppelnennung/ }),
    ).toHaveCount(0);
    for (const id of entryIds) {
      const result = await request.get(api + '/admin/entries/' + id, {
        headers,
      });
      expect(result.status()).toBe(200);
      const body = await result.json();
      expect(
        body.statusProjection.hints.find(
          (hint: { key: string }) => hint.key === 'double_starter',
        ).present,
      ).toBe(false);
      expect(
        body.adminHistory.some((item: { detail: string }) =>
          item.detail.startsWith('Beide behalten'),
        ),
      ).toBe(true);
      expect(body.acceptanceStatus).toBe('pending');
    }
  } finally {
    if (entryIds.length)
      await pool.query('DELETE FROM entry WHERE id=ANY($1::uuid[])', [
        entryIds,
      ]);
    if (groupIds.length)
      await pool.query(
        'DELETE FROM registration_group WHERE id=ANY($1::uuid[])',
        [groupIds],
      );
    if (vehicleIds.length)
      await pool.query('DELETE FROM vehicle WHERE id=ANY($1::uuid[])', [
        vehicleIds,
      ]);
    if (personId)
      await pool.query('DELETE FROM person WHERE id=$1', [personId]);
    await pool.end();
  }
});
