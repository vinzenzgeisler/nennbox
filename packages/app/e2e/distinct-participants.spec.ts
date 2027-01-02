import {
  expectParticipantReady,
  openParticipantSection,
} from './support/portal-navigation.js';
import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';
import { registerAndMailLink } from './support/participant-mail-link.js';
import { withDatabase } from './support/database.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

test('distinct participants: live field errors clear immediately on desktop and mobile', async ({
  page,
  request,
}) => {
  await signInAsAdmin(page);
  const headers = await adminApiHeaders(page.context());
  const call = async (
    path: string,
    method: string,
    data?: unknown,
    status = 200,
  ) => {
    const response = await request.fetch(api + path, {
      method,
      headers: { ...headers, 'content-type': 'application/json' },
      ...(data === undefined ? {} : { data }),
    });
    expect(
      response.status(),
      method + ' ' + path + ': ' + (await response.text()),
    ).toBe(status);
    return response.json();
  };
  await ensurePaymentRecipient(call);
  const slug = 'distinct-' + randomUUID().slice(0, 8);
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: 'Distinct Bergpreis',
      startsOn: '2027-06-01',
      languages: ['de'],
      endsOn: '2027-06-02',
    },
    201,
  );
  const klass = await call(
    '/admin/events/' + event.id + '/classes',
    'POST',
    {
      name: 'Tourenwagen',
      code: 'TW',
      vehicleType: 'car',
      passengerMode: 'optional',
      sortOrder: 0,
      maxParticipants: null,
      closed: false,
    },
    201,
  );
  await call('/admin/events/' + event.id + '/pricing/' + klass.id, 'PUT', {
    baseCents: 0,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  await call('/admin/events/' + event.id + '/registration-form-config', 'PUT', {
    fields: {
      phone: { state: 'optional' },
      emergencyContact: { state: 'optional' },
    },
    features: { passenger: true, spareVehicle: false, multipleEntries: true },
  });
  const terms = 'Teilnahmebedingungen Distinct Bergpreis';
  await call('/admin/events/' + event.id + '/consents', 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text: terms,
        hash: createHash('sha256').update(terms).digest('hex'),
        required: true,
      },
      {
        key: 'health',
        version: '1',
        language: 'de',
        text: 'Ich willige separat in die Speicherung des Notfallkontakts ein.',
        hash: createHash('sha256')
          .update(
            'Ich willige separat in die Speicherung des Notfallkontakts ein.',
          )
          .digest('hex'),
        required: false,
      },
    ],
  });
  await call('/admin/events/' + event.id + '/transitions', 'POST', {
    status: 'open',
  });
  await page.goto('/events/' + slug + '/register');
  const next = page.getByRole('button', { name: /^Weiter:/ });
  await page.getByLabel('Klasse', { exact: true }).selectOption(klass.id);
  await next.click();
  await page.getByLabel('Vorname', { exact: true }).fill('Jörg');
  await page.getByLabel('Nachname', { exact: true }).fill('Müller');
  await page
    .getByLabel('Kontakt-E-Mail', { exact: true })
    .fill(slug + '@example.test');
  await page.getByLabel('Geburtsdatum', { exact: true }).fill('1990-06-15');
  await page.getByLabel('Telefon', { exact: true }).fill('+49 (171) 234567');
  await next.click();
  await page.getByLabel('Hersteller', { exact: true }).fill('Opel');
  await page.getByLabel('Modell', { exact: true }).fill('Kadett');
  await next.click();
  await next.click();
  const emergencyName = page.getByLabel('Notfallkontakt · Name', {
    exact: true,
  });
  const emergencyPhone = page.getByLabel('Notfallkontakt · Telefon', {
    exact: true,
  });
  await emergencyName.fill(' JORG  MULLER ');
  await emergencyPhone.fill('0049 171 234567');
  await emergencyPhone.blur();
  await expect(emergencyName).toHaveAttribute('aria-invalid', 'true');
  await expect(emergencyPhone).toHaveAttribute('aria-invalid', 'true');
  mkdirSync('packages/app/test-results/distinct', { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await emergencyName.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: 'packages/app/test-results/distinct/contact-' + width + '.png',
      fullPage: false,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await emergencyName.fill('Anne Beispiel');
  await emergencyPhone.fill('0049 171 234568');
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  await page.getByRole('checkbox', { name: /Beifahrer/ }).check();
  await page.getByLabel('Vorname Beifahrer', { exact: true }).fill('Jorg');
  const passengerLast = page.getByLabel('Nachname Beifahrer', { exact: true });
  await passengerLast.fill('Muller');
  await passengerLast.blur();
  await expect(passengerLast).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: /^Weiter:/ }).click();
  await expect(passengerLast).toBeVisible();
  await page.getByLabel('Vorname Beifahrer', { exact: true }).fill('Anne');
  await passengerLast.fill('Beispiel');
  await expect(passengerLast).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page
      .locator('.registration-field')
      .getByText(
        'Der Beifahrer muss eine andere Person als der Notfallkontakt sein.',
        { exact: true },
      ),
  ).toBeVisible();
  await passengerLast.fill('Anders');
  await page
    .getByLabel('E-Mail Beifahrer', { exact: true })
    .fill(slug + '-passenger@example.test');
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Weiter:/ }).click();
  await expect(passengerLast).toBeHidden();
});

test('distinct participants: participant changes validate passenger conflicts on submit and visible contact conflicts live', async ({
  page,
  request,
}) => {
  const { link, address } = await registerAndMailLink(page, request, false);
  const driver = await withDatabase(async (query) => {
    const row = (
      await query(
        'SELECT g.id, g.organization_id, g.event_id, p.first_name, p.last_name FROM registration_group g JOIN person p ON p.id=g.person_id WHERE g.contact_email=$1',
        [address],
      )
    ).rows[0];
    const entry = (
      await query('SELECT id FROM entry WHERE registration_group_id=$1', [
        row.id,
      ])
    ).rows[0];
    await query('UPDATE event SET registration_form_config=$2 WHERE id=$1', [
      row.event_id,
      JSON.stringify({
        fields: {
          phone: { state: 'optional' },
          emergencyContact: { state: 'optional' },
        },
        changeRights: {
          firstName: 'free',
          lastName: 'free',
          phone: 'free',
          emergencyContact: 'free',
        },
      }),
    ]);
    await query(
      "UPDATE registration_group SET phone='+49 171 234567', emergency_contact_name='Anne Kontakt', emergency_contact_phone='999' WHERE id=$1",
      [row.id],
    );
    // Fixture represents the driver's separate, versioned health consent, not a bypass in the app.
    await query(
      "INSERT INTO consent_evidence(organization_id,event_id,registration_group_id,text_key,text_version,language,text_hash,accepted_at) VALUES($1,$2,$3,'health','1','de',$4,now())",
      [row.organization_id, row.event_id, row.id, 'f'.repeat(64)],
    );
    await query(
      "INSERT INTO entry_passenger(organization_id,event_id,entry_id,first_name,last_name,source,created_by) VALUES($1,$2,$3,'Bea','Test','admin','smoke-fixture')",
      [row.organization_id, row.event_id, entry.id],
    );
    return {
      firstName: row.first_name as string,
      lastName: row.last_name as string,
    };
  });
  await page.goto(link);
  await expectParticipantReady(page, 'Persönliche-Link-Rallye');
  await openParticipantSection(page, 'entry');
  await expect(
    page.getByLabel('Name Notfallkontakt', { exact: true }),
  ).toBeVisible();
  const portalView = await page.request.get('/public/driver-portal');
  expect(portalView.ok()).toBe(true);
  const portalBody = await portalView.json();
  expect(JSON.stringify(portalBody)).not.toContain('Bea');
  for (const entry of portalBody.entries)
    expect(entry).not.toHaveProperty('passengers');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Deine Nennung' }),
  ).toBeVisible();
  const contact = page.getByLabel('Name Notfallkontakt', { exact: true });
  await contact.fill(driver.firstName + ' ' + driver.lastName);
  await expect(contact).toHaveAttribute('aria-invalid', 'true');
  await contact.fill('Bea Test');
  await expect(contact).not.toHaveAttribute('aria-invalid', 'true');
  const rejectedContact = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.status() === 422,
  );
  await page
    .getByRole('button', { name: 'Änderungen speichern', exact: true })
    .click();
  expect(await (await rejectedContact).json()).toEqual({
    error: 'distinct_participants',
    violations: ['passengerMatchesEmergencyContact'],
  });
  await expect(contact).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText(
      'Der Beifahrer muss eine andere Person als der Notfallkontakt sein.',
      { exact: true },
    ),
  ).toBeVisible();
  const writes: string[] = [];
  page.on('request', (item) => {
    if (item.method() === 'PATCH') writes.push(item.url());
  });
  await page
    .getByRole('button', { name: 'Änderungen speichern', exact: true })
    .click();
  await expect.poll(() => writes.length).toBe(1);
  mkdirSync('packages/app/test-results/distinct', { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await contact.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: 'packages/app/test-results/distinct/portal-' + width + '.png',
      fullPage: false,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await contact.fill('Andere Person');
  await expect(contact).not.toHaveAttribute('aria-invalid', 'true');
  const firstName = page.getByLabel('Vorname', { exact: true });
  const lastName = page.getByLabel('Nachname', { exact: true });
  await firstName.fill('Bea');
  await lastName.fill('Test');
  await expect(lastName).not.toHaveAttribute('aria-invalid', 'true');
  const rejectedDriver = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.status() === 422,
  );
  await page
    .getByRole('button', { name: 'Änderungen speichern', exact: true })
    .click();
  expect(await (await rejectedDriver).json()).toEqual({
    error: 'distinct_participants',
    violations: ['passengerMatchesDriver'],
  });
  await expect(lastName).toHaveAttribute('aria-invalid', 'true');
  await firstName.fill(driver.firstName);
  await lastName.fill(driver.lastName);
  await expect(lastName).not.toHaveAttribute('aria-invalid', 'true');
  const phone = page.getByLabel('Telefon', { exact: true });
  await phone.fill('9 9 9');
  await expect(phone).toHaveAttribute('aria-invalid', 'true');
  await phone.fill('+49 171 234567');
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
});
