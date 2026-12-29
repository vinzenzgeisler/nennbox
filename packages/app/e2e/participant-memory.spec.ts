import { expect, test } from '@playwright/test';
import { memoryEvidence } from './support/memory-evidence.js';
import { adminApiHeaders } from './support/admin-session.js';
import {
  mailTo,
  registerAndMailLink,
} from './support/participant-mail-link.js';
import { withDatabase } from './support/database.js';
import { startRegistration } from './support/registration-navigation.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
const evidence = process.env.MEMORY_SCREENSHOT_DIR;

test('own-purpose memory: real verified email, individually selected reuse, vehicles and complete withdrawal', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const fixture = await registerAndMailLink(page, request, true);
  const slug = new URL(fixture.link).pathname.split('/')[2]!;
  const headers = await adminApiHeaders(page.context());
  const clubResponse = await request.get(api + '/admin/organization', {
    headers,
  });
  expect(clubResponse.ok()).toBe(true);
  const club = (await clubResponse.json()) as { name: string };
  const settings = await request.get(api + '/admin/participant-memory', {
    headers: await adminApiHeaders(page.context()),
  });
  expect(settings.ok()).toBe(true);
  const previous = (await settings.json()) as {
    enabled: boolean;
    retentionDays: number | null;
  };
  try {
    expect(
      (
        await request.patch(api + '/admin/organization', {
          headers,
          data: { name: 'MSC Bergland' },
        })
      ).ok(),
    ).toBe(true);
    const enabled = await request.put(api + '/admin/participant-memory', {
      headers: await adminApiHeaders(page.context()),
      data: { enabled: true },
    });
    expect(enabled.ok()).toBe(true);
    await page.goto(fixture.link);
    await expect(
      page.getByRole('heading', { name: /^Hallo Fiona/ }),
    ).toBeVisible();
    await page.goto('/events/' + slug + '/my-entry#portal-settings');
    await expect(
      page.getByRole('heading', { name: 'Einstellungen', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Gespeicherte Angaben öffnen', exact: true })
      .click();
    await expect(
      page.getByRole('button', {
        name: 'Persönlichen Gedächtnis-Link anfordern',
      }),
    ).toBeVisible();
    await page.getByLabel('Deine eigene E-Mail-Adresse').fill(fixture.address);
    await page
      .getByRole('button', { name: 'Persönlichen Gedächtnis-Link anfordern' })
      .click();
    await expect(
      page.getByText('Die Antwort ist für alle Adressen gleich.', {
        exact: false,
      }),
    ).toBeVisible();
    const mail = await mailTo(
      request,
      fixture.address,
      '/participant-memory#token=',
    );
    const link = mail.match(
      /https?:[/][/][A-Za-z0-9.:-]+[/]participant-memory#token=[A-Za-z0-9_-]+/,
    )?.[0];
    expect(link).toBeTruthy();
    await page.goto(link!);
    await expect(
      page.getByRole('button', { name: 'Einwilligung speichern' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Einwilligung speichern' }),
    ).toBeDisabled();
    await expect(
      page.getByRole('checkbox', {
        name: 'Ich willige freiwillig in die Wiederverwendung ein.',
      }),
    ).not.toBeChecked();
    await page
      .getByRole('checkbox', {
        name: 'Ich willige freiwillig in die Wiederverwendung ein.',
      })
      .check();
    await page.getByRole('button', { name: 'Einwilligung speichern' }).click();
    await expect(
      page.getByText('Einwilligung gespeichert.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Lancia Stratos', { exact: true }),
    ).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    await page.goto('/participant-memory?event=' + slug);
    await expect(
      page.getByRole('heading', {
        name: 'Daten von Persönliche-Link-Rallye übernehmen?',
      }),
    ).toBeVisible();
    await expect(page.locator('.nb-participant-identity')).toHaveText(
      'MSC Bergland',
    );
    await expect(
      page.getByRole('checkbox', { name: /Blutgruppe|Notfall|Beifahrer/ }),
    ).toHaveCount(0);
    const action = page.getByRole('button', {
      name: 'Ausgewählte Angaben übernehmen',
    });
    await expect(action).toBeEnabled();
    expect(
      await action.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          ink: style.color,
          expected: style.getPropertyValue('--brand-primary-text').trim(),
        };
      }),
    ).toEqual({ ink: 'rgb(255, 255, 255)', expected: '#FFFFFF' });
    await memoryEvidence(page, evidence, 'offer');
    await page
      .getByRole('button', { name: 'Vorschau ansehen', exact: true })
      .click();
    await expect(
      page.getByText('Angaben einzeln prüfen', { exact: true }),
    ).toBeFocused();
    await page
      .locator('details')
      .filter({ has: page.getByLabel('Straße', { exact: true }) })
      .locator('summary')
      .click();
    await expect(
      page.getByRole('checkbox', { name: 'Straße', exact: true }),
    ).toBeChecked();
    await page.getByRole('checkbox', { name: 'Straße', exact: true }).uncheck();
    const taken = page.waitForResponse((response) =>
      response.url().endsWith('/participant-memory/take'),
    );
    await page
      .getByRole('button', { name: 'Ausgewählte Angaben übernehmen' })
      .click();
    expect((await taken).status()).toBe(200);
    await expect(
      page.getByText('Übernommen – bitte prüfen.', { exact: false }),
    ).toBeVisible();
    const klass = await withDatabase(async (query) => {
      const result = await query(
        'SELECT ec.id FROM event_class ec JOIN event e ON e.organization_id=ec.organization_id AND e.id=ec.event_id WHERE e.slug=$1',
        [slug],
      );
      return result.rows[0].id as string;
    });
    await startRegistration(page, klass);
    await expect(page.getByLabel('Vorname', { exact: true })).toHaveValue(
      'Fiona',
    );
    await expect(
      page.getByLabel('Straße und Hausnummer', { exact: true }),
    ).toHaveValue('');
    await page.goto('/participant-memory?event=' + slug);
    await page
      .getByRole('button', {
        name: 'Einwilligung und gespeicherte Angaben verwalten',
      })
      .click();
    await page
      .getByRole('button', { name: 'Für neue Nennung auswählen', exact: true })
      .click();
    await page
      .locator('details')
      .filter({ has: page.getByLabel('Hersteller', { exact: true }) })
      .locator('summary')
      .click();
    await expect(
      page.getByRole('checkbox', { name: 'Hersteller', exact: true }),
    ).toBeChecked();
    await page
      .getByRole('button', {
        name: 'Einwilligung und gespeicherte Angaben verwalten',
      })
      .click();
    await expect(
      page.getByRole('heading', {
        name: 'Meine Fahrzeuge und gespeicherte Angaben',
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Lancia Stratos', { exact: true }),
    ).toBeVisible();
    await memoryEvidence(page, evidence, 'settings');
    await page
      .getByRole('button', {
        name: 'Gespeicherte Angaben löschen',
        exact: true,
      })
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const revoke = page.waitForResponse((response) =>
      response.url().endsWith('/consent/revoke'),
    );
    await page
      .getByRole('button', { name: 'Löschen und widerrufen', exact: true })
      .click();
    expect((await revoke).status()).toBe(200);
    await expect(
      page.getByText('Gespeicherte Angaben gelöscht.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('Lancia Stratos', { exact: true })).toHaveCount(
      0,
    );
    await withDatabase(async (query) => {
      for (const table of [
        'participant_memory_profile',
        'participant_memory_vehicle',
        'participant_memory_passenger',
        'participant_memory_document',
      ]) {
        const result = await query(
          'SELECT count(*)::int AS count FROM ' + table + ' WHERE email=$1',
          [fixture.address],
        );
        expect(result.rows[0].count).toBe(0);
      }
      const original = await query(
        "SELECT count(*)::int AS count FROM entry e JOIN registration_group rg ON rg.organization_id=e.organization_id AND rg.id=e.registration_group_id WHERE rg.contact_email=$1 AND e.verification_status='verified' AND e.deleted_at IS NULL",
        [fixture.address],
      );
      expect(original.rows[0].count).toBeGreaterThan(0);
    });
    const known = await request.post(
      api + '/public/participant-memory/request',
      { data: { email: fixture.address, locale: 'de' } },
    );
    const unknown = await request.post(
      api + '/public/participant-memory/request',
      { data: { email: 'unknown-401@example.test', locale: 'de' } },
    );
    expect(known.status()).toBe(unknown.status());
    expect(await known.json()).toEqual(await unknown.json());
    expect(errors).toEqual([]);
  } finally {
    expect(
      (
        await request.patch(api + '/admin/organization', {
          headers,
          data: { name: club.name },
        })
      ).ok(),
    ).toBe(true);
    const restored = await request.put(api + '/admin/participant-memory', {
      headers: await adminApiHeaders(page.context()),
      data: {
        enabled: previous.enabled,
        retentionDays: previous.retentionDays,
      },
    });
    expect(restored.ok()).toBe(true);
  }
});
