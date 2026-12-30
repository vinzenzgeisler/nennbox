import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { deletionFixture } from './support/deletion-fixture.js';
import { withDatabase } from './support/database.js';
const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const evidence = process.env.ENTRY_INLINE_EVIDENCE;
test.use({ reducedMotion: 'reduce' });
test('edits start number and fee in place, reports conflicts and records the reason', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAsAdmin(page);
  const headers = await adminApiHeaders(page.context());
  const eventId = await deletionFixture(page);
  const list = await request.get(api + '/admin/entries?eventId=' + eventId, {
    headers,
  });
  expect(list.status()).toBe(200);
  const { items } = await list.json();
  expect(items).toHaveLength(1);
  const entryId = items[0].id;
  const otherId = await withDatabase(async (query) => {
    const {
      rows: [source],
    } = await query('SELECT * FROM entry WHERE id=$1', [entryId]);
    const {
      rows: [group],
    } = await query(
      'INSERT INTO registration_group(organization_id,event_id,person_id) VALUES($1,$2,$3) RETURNING id',
      [source.organization_id, eventId, source.driver_person_id],
    );
    const {
      rows: [other],
    } = await query(
      'INSERT INTO entry(organization_id,event_id,class_id,registration_group_id,driver_person_id,vehicle_id,orga_code,workflow_revision_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [
        source.organization_id,
        eventId,
        source.class_id,
        group.id,
        source.driver_person_id,
        source.vehicle_id,
        'INLINE447-' + crypto.randomUUID(),
        source.workflow_revision_id,
      ],
    );
    return other.id as string;
  });
  const occupied = await request.put(
    api + '/admin/events/' + eventId + '/entries/' + otherId + '/start-number',
    { headers, data: { startNumber: '4472' } },
  );
  expect(occupied.status()).toBe(200);
  const event = await request.get(api + '/admin/events/' + eventId, {
    headers,
  });
  expect(event.status()).toBe(200);
  const { slug } = await event.json();
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/app/events/' + slug + '/entries/' + entryId);
  const properties = page.locator('.nb-entry-properties');
  await properties
    .getByRole('button', { name: 'Startnummer ändern', exact: true })
    .click();
  const number = properties.getByRole('textbox', {
    name: 'Startnummer',
    exact: true,
  });
  await expect(number).toBeFocused();
  await expect(number).toBeInViewport();
  await number.fill('4471');
  const shot = async (name: string) => {
    if (!evidence) return;
    mkdirSync(evidence, { recursive: true });
    await page.screenshot({
      path: evidence + '/' + name + '.jpg',
      type: 'jpeg',
      quality: 80,
    });
  };
  await shot('desktop-edit');
  await number.press('Enter');
  await expect(
    properties.getByRole('button', { name: 'Startnummer ändern', exact: true }),
  ).toContainText('4471');
  await properties
    .getByRole('button', { name: 'Startnummer ändern', exact: true })
    .click();
  await number.fill('4472');
  await number.press('Enter');
  const error = properties.getByRole('alert');
  await expect(error).toContainText('Nummer belegt');
  await expect(error).toBeInViewport();
  await expect(number).toHaveAttribute(
    'aria-describedby',
    (await error.getAttribute('id'))!,
  );
  await expect(number).toHaveValue('4472');
  await shot('desktop-error');
  await number.press('Escape');
  await expect(number).toHaveCount(0);
  await properties
    .getByRole('button', { name: 'Startgeld ändern', exact: true })
    .click();
  const amount = properties.getByRole('textbox', {
    name: 'Startgeld (EUR)',
    exact: true,
  });
  await expect(
    properties.getByRole('textbox', { name: 'Grund', exact: true }),
  ).toHaveCount(0);
  await amount.fill('-1');
  await properties
    .getByRole('textbox', { name: 'Grund', exact: true })
    .fill('Inline-Test #447');
  await amount.press('Enter');
  await expect(properties.getByRole('alert')).toContainText('nichtnegativen');
  await amount.fill('12,34');
  await page.setViewportSize({ width: 390, height: 844 });
  await amount.scrollIntoViewIfNeeded();
  await expect(amount).toBeInViewport();
  await shot('phone-edit');
  await amount.press('Enter');
  await expect(
    properties.getByRole('button', { name: 'Startgeld ändern', exact: true }),
  ).toContainText('12,34');
  await page.getByRole('tab', { name: 'Verlauf', exact: true }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Betrag angepasst');
  await expect(page.getByRole('tabpanel')).toContainText('Inline-Test #447');
  const fresh = await request.get(api + '/admin/entries/' + entryId, {
    headers,
  });
  const detail = await fresh.json();
  expect(detail.assignedStartNumber).toBe('4471');
  expect(detail.priceSnapshot.totalCents).toBe(1234);
  expect(
    detail.adminHistory.some(
      (item: {
        label: string;
        detail: string;
        actor: string;
        occurredAt: string;
      }) =>
        item.label === 'amount_adjusted' &&
        item.detail.includes('Inline-Test #447') &&
        item.actor &&
        item.occurredAt,
    ),
  ).toBe(true);
  if (evidence) {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto('/components');
    await page
      .getByRole('button', { name: 'Startnummer bearbeiten', exact: true })
      .click();
    await page
      .locator('.nb-app-inline-edit')
      .first()
      .screenshot({ path: '/tmp/f447-catalog.jpg', type: 'jpeg', quality: 80 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.nb-app-inline-edit').first().screenshot({
      path: '/tmp/f447-catalog-phone.jpg',
      type: 'jpeg',
      quality: 80,
    });
  }
});
