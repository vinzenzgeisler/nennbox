import { openProfileEntry, openSettingsCard } from './support/settings.js';
import {
  continueRegistration,
  passOptionalRegistrationSteps,
  startRegistration,
} from './support/registration-navigation.js';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { openEventSetup, signInAsAdmin } from './support/admin-session.js';

test.use({ timezoneId: 'Europe/Berlin' });

test('admin creates a class, terms and opens its public registration in the UI', async ({
  page,
}) => {
  test.setTimeout(60_000);

  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  await openEventSetup(page);
  // Einrichten preselects the active event; creating a new one is explicit.
  await page.waitForLoadState('networkidle');
  await page
    .getByRole('button', { name: 'Neue Veranstaltung einrichten' })
    .click();
  await expect(
    page.getByLabel('Name der Veranstaltung', { exact: true }),
  ).toHaveValue('');

  const suffix = randomUUID().slice(0, 8);
  const name = `UI Setup ${suffix}`;
  const terms = `Teilnahmebedingungen ${suffix}`;
  await page.getByLabel('Name der Veranstaltung', { exact: true }).fill(name);
  await page.getByLabel('Beginn', { exact: true }).fill('2027-06-01');
  await page.getByLabel('Ende', { exact: true }).fill('2027-06-02');
  await page.getByRole('checkbox', { name: 'Englisch', exact: true }).uncheck();
  // Named setup actions replace generic labels; all domain assertions stay unchanged.
  await page
    .getByLabel('Nennbeginn', { exact: true })
    .fill('2026-01-15T09:30:15');
  await page
    .getByLabel('Nennschluss', { exact: true })
    .fill('2027-05-31T18:45:30');
  await page
    .getByRole('button', { name: 'Weiter zu Klassen', exact: true })
    .click();
  // Previous event provides actual classes, never invented race categories.
  await page.getByLabel('Klassenname').first().fill('Motorrad');
  await page.getByLabel('Kürzel', { exact: true }).first().fill('MOTO');
  await page.getByLabel('Fahrzeugtyp').first().selectOption('motorcycle');
  await page.getByLabel('Startgeld in Euro').first().fill('25,50');
  await page
    .getByRole('button', { name: 'Weiter zur Zahlung', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Weiter zur Prüfung', exact: true })
    .click();
  const creation = page.waitForResponse(
    (response) =>
      response.url().endsWith('/admin/events/setup') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Veranstaltung anlegen', exact: true })
    .click();
  const created = await creation;
  expect(created.status(), await created.text()).toBe(201);
  await expect(created.json()).resolves.toMatchObject({
    status: 'draft',
    registrationOpensAt: '2026-01-15T08:30:15.000Z',
    registrationClosesAt: '2027-05-31T16:45:30.000Z',
  });
  await expect(page).toHaveURL(/\/app\/events\/[^/]+\/settings\/setup$/);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  // Existing-event terms have one editor in Formular, not in Einrichten.
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Formular');
  // This German-only event needs only German participation terms.
  await page
    .getByLabel('Text der Einwilligung', { exact: true })
    .first()
    .fill(terms);
  // Blood group and emergency contact need their own health consent.
  await page.getByRole('button', { name: 'Einwilligung hinzufügen' }).click();
  await page.getByLabel('Schlüssel', { exact: true }).last().fill('health');
  await page
    .getByLabel('Text der Einwilligung', { exact: true })
    .last()
    .fill(
      'Ich willige freiwillig in die Speicherung meiner Gesundheitsangaben ein.',
    );
  await page
    .getByRole('button', { name: 'Einwilligungen speichern', exact: true })
    .click();
  await expect(
    page.getByText('Einwilligungen gespeichert.', { exact: true }),
  ).toBeVisible();
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Eckdaten & Klassen');
  await page.getByLabel('Veranstaltername').fill(`MSC ${suffix}`);
  await page
    .getByLabel('Veranstalteranschrift')
    .fill('Rennweg 1, 12345 Berlin');
  await page.getByLabel('Name des Zahlungsempfängers').fill(`MSC ${suffix}`);
  await page
    .getByLabel('Anschrift des Zahlungsempfängers')
    .fill('Rennweg 1, 12345 Berlin');
  await page.getByLabel('IBAN').fill('DE89370400440532013000');
  await page.getByLabel('BIC (optional)').fill('COBADEFFXXX');
  await page.getByLabel('Anreisehinweise').fill(`Anreise Tor ${suffix}`);
  await page.getByLabel('Fahrerlagerhinweise').fill(`Fahrerlager ${suffix}`);
  const verificationDir = process.env.DESIGN_VERIFICATION_DIR;
  if (verificationDir) {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      if (!width || !height) continue;
      await page.setViewportSize({ width, height });
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo(0, 0);
      });
      await page.screenshot({
        path: `${verificationDir}/setup-${width}x${height}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  const opening = page.waitForResponse(
    (response) =>
      response.url().endsWith('/transitions') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Speichern und Nennung öffnen' })
    .click();
  const opened = await opening;
  expect(opened.status(), await opened.text()).toBe(200);
  await expect(opened.json()).resolves.toMatchObject({
    registrationOpensAt: '2026-01-15T08:30:15.000Z',
    registrationClosesAt: '2027-05-31T16:45:30.000Z',
  });

  await expect(
    page.getByRole('status').filter({
      hasText: 'Veranstaltung gespeichert und Nennung geöffnet.',
    }),
  ).toBeVisible();
  const setupNav = page.getByRole('navigation', {
    name: 'Abschnittsnavigation',
  });
  await setupNav
    .getByRole('link', { name: /Veranstalter und Zahlung/ })
    .click();
  const organizerSettings = page.locator('#event-setup-organizer');
  await expect(
    organizerSettings.getByText('Zahlungsarten für diese Veranstaltung', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    organizerSettings.getByLabel(
      'Online-Zahlungen bei Absage automatisch erstatten',
    ),
  ).toBeVisible();
  await organizerSettings
    .getByLabel('Online bezahlen anbieten (Stripe)')
    .check();
  await organizerSettings
    .getByRole('radio', {
      name: /^Nur bestimmte Zahlungsarten anbieten/,
    })
    .check();
  await organizerSettings
    .getByLabel('Karte (inkl. Apple Pay und Google Pay)', { exact: true })
    .check();
  await expect(
    organizerSettings.getByLabel('SEPA-Lastschrift', { exact: true }),
  ).toHaveCount(0);
  await organizerSettings
    .getByRole('button', {
      name: 'Zahlungseinstellungen speichern',
      exact: true,
    })
    .click();
  await expect(
    organizerSettings.getByText('Zahlungseinstellungen gespeichert.', {
      exact: true,
    }),
  ).toBeVisible();
  if (verificationDir) {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: `${verificationDir}/payment-settings-${width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await expect(
    setupNav.getByRole('link', { name: /Formularfelder/ }),
  ).toHaveCount(0);
  await expect(
    setupNav.getByRole('link', { name: /Teilnahmebedingungen/ }),
  ).toHaveCount(0);
  await setupNav
    .getByRole('link', { name: /Startnummern & Warteliste/ })
    .click();
  const numberSettings = page.getByRole('region', {
    name: 'Startnummern & Warteliste',
  });
  await expect(numberSettings).toBeVisible();
  await numberSettings
    .getByRole('button', { name: 'Nummernbereich hinzufügen' })
    .click();
  await numberSettings
    .getByLabel('Gilt für')
    .selectOption({ label: 'Motorrad' });
  await numberSettings.getByLabel('Von', { exact: true }).fill('10');
  await numberSettings.getByLabel('Bis', { exact: true }).fill('20');
  await numberSettings.getByLabel('Reserviert (Komma-getrennt)').fill('10');
  await numberSettings.getByLabel('Vergabe').selectOption('driver_choice');
  await numberSettings
    .getByLabel('Bei freiem Platz automatisch nachrücken lassen')
    .check();
  await numberSettings.getByLabel('Bestätigungsfrist (Stunden)').fill('24');
  await numberSettings
    .getByRole('button', { name: 'Speichern', exact: true })
    .click();
  await expect(numberSettings.getByRole('status')).toContainText(
    'Einstellungen gespeichert.',
  );
  await numberSettings
    .getByRole('button', { name: 'Alle offenen Nummern vergeben' })
    .click();
  await expect(numberSettings.getByRole('status')).toContainText(
    'keine offenen Nummern',
  );
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      window.scrollTo(0, 0);
    });
    if (width === 390) {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      // The unfolded tree marks group and item as current: the first one is the section the page is on.
      const activeLink = setupNav.locator('a[aria-current="true"]').first();
      // boundingBox() does not wait: the current marker follows the viewport change asynchronously.
      await expect(activeLink).toBeVisible();
      const navBox = await setupNav.boundingBox();
      const linkBox = await activeLink.boundingBox();
      expect(navBox && linkBox && linkBox.x < navBox.x + navBox.width).toBe(
        true,
      );
    }
    if (verificationDir)
      await page.screenshot({
        path: `${verificationDir}/numbers-waitlist-${width}x${height}.png`,
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await setupNav.getByRole('link', { name: /Veranstaltung$/ }).click();
  const publicLink = page.getByRole('link', { name: /\/events\/.*\/register/ });
  await expect(publicLink).toBeVisible();
  const url = await publicLink.getAttribute('href');
  expect(url).toBeTruthy();
  if (!url) throw new Error('public registration link was not provided');

  await page.reload();
  await openEventSetup(page);
  await page
    .getByRole('combobox', {
      name: 'Gespeicherte Veranstaltung bearbeiten',
      exact: true,
    })
    .selectOption({ label: name });
  await expect(page.getByLabel('Nennbeginn', { exact: true })).toHaveValue(
    '2026-01-15T09:30:15',
  );
  await expect(page.getByLabel('Nennschluss', { exact: true })).toHaveValue(
    '2027-05-31T18:45:30',
  );
  await expect(
    page.getByRole('region', { name: 'Nennzeitraum' }),
  ).toContainText('Alle Uhrzeiten in Europe/Berlin.');
  const lifecycle = page.getByRole('region', { name: 'Lebenszyklus' });
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geöffnet');
  await lifecycle
    .getByRole('button', { name: 'Nennung jetzt schließen', exact: true })
    .click();
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geschlossen');
  await page
    .getByRole('button', {
      name: 'Speichern und Nennung wieder öffnen',
      exact: true,
    })
    .click();
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geöffnet');
  await expect(page.getByLabel('Veranstaltername')).toHaveValue(
    `MSC ${suffix}`,
  );
  await expect(page.getByLabel('IBAN')).toHaveValue('DE89370400440532013000');
  await expect(page.getByLabel('Anschrift des Zahlungsempfängers')).toHaveValue(
    'Rennweg 1, 12345 Berlin',
  );
  await expect(page.getByLabel('BIC (optional)')).toHaveValue('COBADEFFXXX');
  await expect(page.getByLabel('Veranstalteranschrift')).toHaveValue(
    'Rennweg 1, 12345 Berlin',
  );

  await expect(page.getByLabel('Anreisehinweise')).toHaveValue(
    `Anreise Tor ${suffix}`,
  );
  // The central editor shares the live participant preview.
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Formular');
  await page
    .locator('summary')
    .filter({ hasText: /^Notfall und Gesundheit$/ })
    .click();
  await page
    .getByRole('radiogroup', { name: 'Blutgruppe' })
    .getByRole('radio', { name: 'Pflicht' })
    .check();
  await expect(
    page
      .getByRole('region', { name: 'Live-Vorschau · Nennformular' })
      .getByLabel('Blutgruppe'),
  ).toHaveAttribute('required', '');
  await page.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(
    page.getByText('Einstellungen gespeichert.', { exact: true }),
  ).toBeVisible();
  if (verificationDir) {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `${verificationDir}/fields-setup-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await page.goto(url);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByText('Veranstaltung & Kontakt', { exact: true }).click();
  await expect(page.getByText(`Anreise Tor ${suffix}`)).toBeVisible();
  await expect(page.getByText('Rennweg 1, 12345 Berlin')).toBeVisible();
  await expect(page.getByText(`Fahrerlager ${suffix}`)).toBeVisible();
  await expect(page.getByText('DE89370400440532013000')).toHaveCount(0);
  if (verificationDir) {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      if (!width || !height) continue;
      await page.setViewportSize({ width, height });
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo(0, 0);
      });
      await page.screenshot({
        path: `${verificationDir}/public-${width}x${height}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  await startRegistration(page, { label: 'Motorrad (MOTO)' });
  await page.getByLabel('Vorname').fill(`UI${suffix}`);
  await page.getByLabel('Nachname').fill('Setup');
  await page
    .getByLabel('Kontakt-E-Mail')
    .fill(`participant-${suffix}@example.test`);
  await page.getByLabel('Geburtsdatum').fill('1990-12-10');
  await page.getByLabel('Telefon', { exact: true }).fill('+49 151 1234567');
  await continueRegistration(page, 'Fahrer');
  await expect(page.getByLabel('Wunsch-Startnummer')).toBeVisible();
  await page.getByLabel('Wunsch-Startnummer').fill('11');
  await page.getByLabel('Hersteller').fill('Honda');
  await page.getByLabel('Modell').fill('CB500');
  await continueRegistration(page, 'Fahrzeug');
  await passOptionalRegistrationSteps(page, 'Notfall & Gesundheit');
  await expect(page.getByLabel('Blutgruppe')).toHaveAttribute('required', '');
  await continueRegistration(page, 'Notfall & Gesundheit');
  await expect(page.getByLabel('Blutgruppe')).toBeVisible();
  await page.getByLabel('Blutgruppe').selectOption('0-');
  await continueRegistration(page, 'Notfall & Gesundheit');
  await expect(page.getByText(terms)).toBeVisible();
  const consent = page.getByRole('checkbox');
  await expect(consent).toHaveCount(2);
  for (const item of await consent.all()) await item.check();
  await continueRegistration(page, 'Bestätigungen');
  await page.getByLabel('Später bezahlen').check();
  const submission = page.waitForResponse((response) =>
    response.url().includes('/registration/submissions'),
  );
  await page.getByRole('button', { name: 'Nennung absenden' }).click();
  const submissionResponse = await submission;
  expect(submissionResponse.status(), await submissionResponse.text()).toBe(
    202,
  );
  await expect(page.getByRole('status')).toContainText(
    'Nennung eingegangen. Bitte bestätige die E-Mail-Adresse über den zugesandten Link.',
  );
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: name });
  const row = page.getByRole('row').filter({ hasText: `UI${suffix} Setup` });
  await expect(row).toBeVisible();
  await row.locator('button[data-entry-action]').dblclick();
  const detail = page.getByRole('region', {
    name: 'Nennung im Detail',
    exact: true,
  });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('0-');
  if (verificationDir) {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      // The shell closes an open detail while its layout settles, and docked
      // widths open the preview first; open the detail again until it stays.
      await expect(async () => {
        if (!(await detail.isVisible())) {
          const full = page.getByRole('button', { name: 'Nennung öffnen' });
          if (await full.isVisible()) await full.click();
          else await row.locator('button[data-entry-action]').dblclick();
        }
        await expect(detail).toContainText('0-', { timeout: 1_000 });
        await page.waitForTimeout(400);
        await expect(detail).toContainText('0-', { timeout: 1_000 });
      }).toPass();
      await page.screenshot({
        path: `${verificationDir}/fields-detail-${width}.png`,
        fullPage: true,
      });
    }
  }

  // Complete only this test's event, after proving its public registration works.
  await page.goto('/app');
  await openEventSetup(page);
  await page
    .getByRole('combobox', {
      name: 'Gespeicherte Veranstaltung bearbeiten',
      exact: true,
    })
    .selectOption({ label: name });
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geöffnet');
  await lifecycle
    .getByRole('button', { name: 'Nennung jetzt schließen', exact: true })
    .click();
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geschlossen');
  // Completion now requires an elapsed event. Keep the future registration
  // fixture above, then advance only this test-owned event through its end.
  const pastDay = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel('Beginn', { exact: true }).fill(pastDay(2));
  await page.getByLabel('Ende', { exact: true }).fill(pastDay(1));
  const dated = page.waitForResponse(
    (response) =>
      response.url().includes('/admin/events/') &&
      response.request().method() === 'PATCH',
  );
  await page
    .getByRole('button', { name: 'Änderungen speichern', exact: true })
    .click();
  expect((await dated).ok()).toBe(true);
  const finish = lifecycle.getByRole('button', {
    name: 'Veranstaltung abschließen',
    exact: true,
  });
  const confirmation = page.getByRole('dialog', {
    name: 'Veranstaltung endgültig abschließen?',
    exact: true,
  });
  await finish.click();
  await expect(confirmation).toBeVisible();
  await confirmation
    .getByRole('button', { name: 'Abbrechen', exact: true })
    .click();
  await expect(confirmation).toHaveCount(0);
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geschlossen');

  // Reload proves cancellation kept the persisted event closed.
  await page.reload();
  await openEventSetup(page);
  await page
    .getByRole('combobox', {
      name: 'Gespeicherte Veranstaltung bearbeiten',
      exact: true,
    })
    .selectOption({ label: name });
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geschlossen');
  await finish.click();
  await confirmation
    .getByRole('button', { name: 'Endgültig abschließen', exact: true })
    .click();
  await expect(confirmation).toHaveCount(0);
  await expect(lifecycle.getByRole('status')).toHaveText(
    'Veranstaltung abgeschlossen',
  );
  await page.reload();
  await openEventSetup(page);
  await page
    .getByRole('combobox', {
      name: 'Gespeicherte Veranstaltung bearbeiten',
      exact: true,
    })
    .selectOption({ label: name });
  await expect(lifecycle.getByRole('status')).toHaveText(
    'Veranstaltung abgeschlossen',
  );
  await expect(finish).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: 'Speichern und Nennung wieder öffnen',
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: 'Speichern und Nennung öffnen',
      exact: true,
    }),
  ).toBeDisabled();
  await page.goto('/app');
  await page
    .getByRole('combobox', { name: 'Veranstaltung', exact: true })
    .selectOption({ label: name });
  await expect(row).toBeVisible();
});
