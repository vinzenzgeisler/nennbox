import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';
const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
for (const width of [1440, 390])
  test(
    'approved registration redesign at ' + width,
    async ({ page, request }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 1000 });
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
      const slug = 'redesign-' + randomUUID().slice(0, 8);
      const driverLastName = 'Hagedorn-' + slug.slice(-4);
      const event = await call(
        '/admin/events',
        'POST',
        {
          slug,
          name: 'Nennformular-Prüfung ' + slug,
          startsOn: '2027-06-12',
          endsOn: '2027-06-13',
        },
        201,
      );
      const klass = await call(
        '/admin/events/' + event.id + '/classes',
        'POST',
        {
          name: 'M4 · bis 250 cm³',
          code: 'M4',
          vehicleType: 'car',
          passengerMode: 'required',
          sortOrder: 0,
          maxParticipants: null,
          closed: false,
        },
        201,
      );
      await call('/admin/events/' + event.id + '/pricing/' + klass.id, 'PUT', {
        baseCents: 9000,
        additionalEntryAdjustmentCents: 0,
        earlyBirdDeadline: null,
        earlyBirdDiscountCents: 0,
      });
      await call(
        '/admin/events/' + event.id + '/registration-form-config',
        'PUT',
        {
          fields: {
            phone: { state: 'required' },
            country: { state: 'required' },
            bloodGroup: { state: 'optional' },
            emergencyContact: { state: 'optional' },
          },
          features: {
            passenger: true,
            spareVehicle: false,
            multipleEntries: true,
          },
          customFields: [
            {
              key: 'travel',
              type: 'yes_no',
              required: true,
              label: {
                de: 'Reist du mit Anhänger an?',
                en: 'Are you bringing a trailer?',
              },
            },
          ],
        },
      );
      const terms = [
        {
          key: 'participation',
          text: 'Ich habe die Teilnahmebedingungen gelesen und akzeptiere sie.',
          required: true,
        },
        {
          key: 'health',
          text: 'Ich willige in die Verarbeitung meiner Gesundheitsdaten und meines Notfallkontakts ein.',
          required: false,
        },
      ];
      await call('/admin/events/' + event.id + '/consents', 'PUT', {
        terms: terms.map((term) => ({
          ...term,
          language: 'de',
          version: '1',
          hash: createHash('sha256').update(term.text).digest('hex'),
        })),
      });
      await call('/admin/events/' + event.id + '/transitions', 'POST', {
        status: 'open',
      });
      await page.goto('/events/' + slug + '/register');
      const next = page.getByRole('button', { name: 'Weiter', exact: true });
      const legend = page.locator('#registration-form > fieldset > legend');
      const directory = 'packages/app/test-results/form-365';
      mkdirSync(directory, { recursive: true });
      const snap = async (name: string) => {
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: directory + '/' + name + '-' + width + '-gesamt.png',
          fullPage: true,
        });
        await page.screenshot({
          path: directory + '/' + name + '-' + width + '.png',
          fullPage: false,
        });
      };
      await page.getByLabel('Klasse', { exact: true }).selectOption(klass.id);
      await expect(
        page.getByText('Schritt 1 von 7 · Start & Klasse', { exact: true }),
      ).toBeAttached();
      await snap('formular-start');
      await next.click();
      await expect(legend).toHaveText('Fahrer');
      await page.getByLabel('Vorname', { exact: true }).fill('Paul');
      await page.getByLabel('Nachname', { exact: true }).fill(driverLastName);
      await page.getByLabel('Geburtsdatum', { exact: true }).fill('1981-05-16');
      const email = page.getByLabel('Kontakt-E-Mail', { exact: true });
      await email.fill('paul@');
      await email.blur();
      await expect(email).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      await page.getByLabel('Telefon', { exact: true }).fill('+49 170 1234567');
      await page
        .getByLabel('Reist du mit Anhänger an?', { exact: true })
        .selectOption('no');
      await next.click();
      await expect(page.locator('#registration-errors')).toBeVisible();
      await snap('formular-fehler-fahrer');
      await page.locator('#registration-errors a').first().click();
      await expect(email).toBeFocused();
      await email.fill(slug + '@example.test');
      await expect(email).not.toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      await page
        .getByLabel('Straße und Hausnummer', { exact: true })
        .fill('Bergstraße 12');
      await page.getByLabel('PLZ', { exact: true }).fill('53111');
      await page.getByLabel('Ort', { exact: true }).fill('Bonn');
      const country = page.getByLabel('Land', { exact: true });
      await expect(country.locator('option')).toHaveCount(250);
      expect(
        await country
          .locator('option')
          .evaluateAll((options) =>
            options
              .slice(1, 4)
              .map((option) => (option as HTMLOptionElement).value),
          ),
      ).toEqual(['DE', 'AT', 'CH']);
      await country.selectOption('FR');
      await expect(country.locator('option:checked')).toHaveText('Frankreich');
      await country.selectOption('DE');
      await snap('formular-fahrer');
      await next.click();
      await expect(legend).toHaveText('Fahrzeug');
      await page.getByLabel('Hersteller', { exact: true }).fill('BMW');
      await page.getByLabel('Modell', { exact: true }).fill('R 25');
      await page.getByLabel('Baujahr', { exact: true }).fill('1954');
      await snap('formular-fahrzeug');
      await next.click();
      await expect(legend).toHaveText('Beifahrer');
      await expect(
        page.getByRole('checkbox', { name: 'Beifahrer hinzufügen' }),
      ).toHaveCount(0);
      await page.getByLabel('Vorname Beifahrer', { exact: true }).fill('Erika');
      await page
        .getByLabel('Nachname Beifahrer', { exact: true })
        .fill('Bergmann');
      await snap('formular-beifahrer');
      await next.click();
      await expect(legend).toHaveText('Notfall & Gesundheit');
      const emergencyName = page.getByLabel('Notfallkontakt · Name', {
        exact: true,
      });
      const emergencyPhone = page.getByLabel('Notfallkontakt · Telefon', {
        exact: true,
      });
      await emergencyName.fill('Paul ' + driverLastName);
      await emergencyName.blur();
      await emergencyPhone.fill('+49 171 7654321');
      await next.click();
      await expect(page.locator('#registration-errors')).toBeVisible();
      await snap('formular-fehler-notfall');
      await emergencyName.fill('Anna Hagedorn');
      await expect(emergencyName).not.toHaveAttribute('aria-invalid', 'true');
      await page.getByLabel('Blutgruppe', { exact: true }).selectOption('B+');
      await snap('formular-notfall');
      await next.click();
      await expect(legend).toHaveText('Bestätigungen');
      await next.click();
      await expect(page.locator('#registration-errors')).toBeVisible();
      await snap('formular-fehler-bestaetigungen');
      for (const checkbox of await page.getByRole('checkbox').all())
        await checkbox.check();
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      await snap('formular-bestaetigungen');
      await next.click();
      await expect(legend).toHaveText('Zahlung & Übersicht');
      await expect(
        page.getByRole('radiogroup', { name: 'Zahlungsart' }),
      ).toBeVisible();
      await snap('formular-pruefen');
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith('/registration/submissions'),
      );
      const submitted = page.waitForRequest(
        (request) =>
          request.method() === 'POST' &&
          request.url().endsWith('/registration/submissions'),
      );
      await page
        .getByRole('button', { name: 'Nennung absenden', exact: true })
        .click();
      const response = await responsePromise;
      expect(response.ok(), `Submission HTTP ${response.status()}`).toBe(true);
      const body = (await submitted).postDataJSON();
      expect(body.person.country).toBe('DE');
      expect(body.customAnswers.travel).toBe(false);
      expect(body.entries[0].passenger.firstName).toBe('Erika');
      await expect(
        page.getByText(
          'Nennung eingegangen. Bitte bestätige die E-Mail-Adresse über den zugesandten Link.',
          { exact: true },
        ),
      ).toBeVisible();
      await snap('formular-bestaetigung');
    },
  );
