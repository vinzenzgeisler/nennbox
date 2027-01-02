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
      const upload = await request.post(
        api + '/admin/organization/registration-assets',
        {
          headers,
          multipart: {
            kind: 'logoLight',
            file: {
              name: 'club-logo.svg',
              mimeType: 'image/svg+xml',
              buffer: Buffer.from(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 48"><path d="M4 40 40 4l36 36H58L40 22 22 40Z" fill="#fff"/><path d="M65 40 95 10l30 30h-18L95 28 83 40Z" fill="#f5c518"/><path d="M132 10h24v6h-24zm0 12h24v6h-24zm0 12h24v6h-24z" fill="#fff"/></svg>',
              ),
            },
          },
        },
      );
      expect(upload.status()).toBe(201);
      const { objectId: logoLightObjectId } = await upload.json();
      const slug = 'redesign-' + randomUUID().slice(0, 8);
      const driverLastName = 'Hagedorn-' + slug.slice(-4);
      const event = await call(
        '/admin/events',
        'POST',
        {
          slug,
          name: 'Nennformular-Prüfung ' + slug,
          startsOn: '2027-06-12',
          languages: ['de'],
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
          branding: {
            logoLightObjectId,
            logoDarkObjectId: null,
            headerImageObjectId: null,
            primaryColor: '#1F4AA8',
            accentColor: '#F5C518',
            headingFont: 'archivo',
            corners: 'rounded',
          },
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
      const next = page.getByRole('button', { name: /^Weiter:/ });
      const legend = page.locator('#registration-form > fieldset > legend');
      const directory = 'packages/app/test-results/form-365';
      mkdirSync(directory, { recursive: true });
      const snap = async (name: string, resetScroll = true) => {
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        if (
          width === 390 &&
          (await page.locator('.registration-progress').count())
        ) {
          const current = await page
            .locator('.registration-progress [aria-current="step"]')
            .boundingBox();
          const list = await page
            .locator('.registration-progress ol')
            .boundingBox();
          expect(current).not.toBeNull();
          expect(list).not.toBeNull();
          expect(current!.x).toBeGreaterThanOrEqual(list!.x - 1);
          expect(current!.x + current!.width).toBeLessThanOrEqual(
            list!.x + list!.width + 1,
          );
        }
        const feedback = page.locator('.registration-validation-toast');
        if (await feedback.isVisible()) {
          const hint = await feedback.boundingBox();
          const action = await next.boundingBox();
          expect(hint).not.toBeNull();
          expect(action).not.toBeNull();
          expect(
            hint!.x + hint!.width <= action!.x ||
              action!.x + action!.width <= hint!.x ||
              hint!.y + hint!.height <= action!.y ||
              action!.y + action!.height <= hint!.y,
          ).toBe(true);
        }
        if (resetScroll) await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: directory + '/' + name + '-' + width + '-gesamt.png',
          fullPage: true,
        });
        await page.screenshot({
          path: directory + '/' + name + '-' + width + '.png',
          fullPage: false,
        });
      };
      const logo = page.locator('.registration-header .registration-logo');
      await expect(logo).toBeVisible();
      await expect(logo).toHaveAttribute(
        'src',
        new RegExp('/registration-assets/' + logoLightObjectId + '$'),
      );
      await expect
        .poll(() =>
          logo.evaluate((image: HTMLImageElement) => image.naturalWidth),
        )
        .toBeGreaterThan(0);
      await expect(page.locator('.registration-header')).toHaveCSS(
        'background-color',
        'rgb(31, 74, 168)',
      );
      await snap('formular-branding');
      await page.getByLabel('Klasse', { exact: true }).selectOption(klass.id);
      const navigation = page.getByRole('navigation', {
        name: 'Anmeldeschritte',
      });
      await expect(navigation.locator('li[aria-current="step"]')).toHaveText(
        'Start & Klasse',
      );
      await expect(navigation.locator('li')).toHaveCount(7);
      await expect(navigation).not.toContainText(/Schritt \d|0[1-7]/);
      await expect(navigation.getByRole('progressbar')).toHaveAttribute(
        'value',
        '1',
      );
      await expect(next).toHaveText('Weiter: Fahrer');
      await snap('formular-start');
      await snap('hinweis-d-info');
      await next.click();
      await expect(legend).toHaveText('Fahrer');
      await expect(
        page.getByRole('heading', { name: 'Wer fährt?', exact: true }),
      ).toBeVisible();
      await expect(page.locator('#registration-step-title')).toBeFocused();
      await snap('hinweis-d-leer');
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
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      await expect(email).toBeFocused();
      const toast = page.locator('.registration-validation-toast');
      await expect(toast).toHaveAttribute('role', 'status');
      await expect(toast).toContainText(/Angabe/);
      await snap('hinweis-d-toast', false);
      await expect(toast).toBeEmpty({ timeout: 6000 });
      await snap('formular-fehler-fahrer', false);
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
      await snap('hinweis-d-korrigiert');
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
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      await expect(emergencyName).toBeFocused();
      const emergencyId = await emergencyName.getAttribute('id');
      await expect(emergencyName).toBeFocused();
      const emergencyError = page.locator('[id="' + emergencyId + '-error"]');
      const assertAboveActions = async () => {
        const [field, error, actions] = await Promise.all([
          emergencyName.boundingBox(),
          emergencyError.boundingBox(),
          page.locator('.registration-actions').boundingBox(),
        ]);
        expect(field).not.toBeNull();
        expect(error).not.toBeNull();
        expect(actions).not.toBeNull();
        expect(field!.y).toBeGreaterThanOrEqual(0);
        expect(error!.y).toBeGreaterThanOrEqual(0);
        expect(field!.y + field!.height).toBeLessThan(actions!.y);
        expect(error!.y + error!.height).toBeLessThan(actions!.y);
      };
      if (width === 390) {
        await assertAboveActions();
        // Native/programmatic focus must reserve space for the error too.
        await emergencyName.blur();
        await page.evaluate(() => window.scrollTo(0, 0));
        await emergencyName.focus();
        await assertAboveActions();
      }
      await snap('formular-fehler-notfall', false);
      await emergencyName.fill('Anna Hagedorn');
      await expect(emergencyName).not.toHaveAttribute('aria-invalid', 'true');
      await page.getByLabel('Blutgruppe', { exact: true }).selectOption('B+');
      await snap('formular-notfall');
      await next.click();
      await expect(legend).toHaveText('Bestätigungen');
      await next.click();
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      await expect(page.getByRole('checkbox').first()).toBeFocused();
      await snap('formular-fehler-bestaetigungen', false);
      for (const checkbox of await page.getByRole('checkbox').all())
        await checkbox.check();
      await expect(page.locator('#registration-errors')).toHaveCount(0);
      if (width === 390) {
        const summary = page.getByRole('complementary', {
          name: 'Deine Nennung',
        });
        await summary.evaluate((element) =>
          element.scrollIntoView({ block: 'end' }),
        );
        const summaryBox = await summary.boundingBox();
        const actionsBox = await page
          .locator('.registration-actions')
          .boundingBox();
        expect(summaryBox).not.toBeNull();
        expect(actionsBox).not.toBeNull();
        expect(summaryBox!.y).toBeGreaterThanOrEqual(0);
        expect(summaryBox!.y + summaryBox!.height).toBeLessThan(actionsBox!.y);
        await snap('formular-zusammenfassung-mobil', false);
      }
      await snap('formular-bestaetigungen');
      await next.click();
      await expect(legend).toHaveText('Zahlung & Übersicht');
      await expect(
        page.locator('.registration-review-detail').first(),
      ).toContainText('16.05.1981');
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
