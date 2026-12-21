import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

for (const locale of ['de', 'en'] as const) {
  test(
    'registration validation catalog stays visible and functional in ' + locale,
    async ({ page, request }) => {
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
      const slug = 'i18n-' + locale + '-' + randomUUID().slice(0, 8);
      const event = await call(
        '/admin/events',
        'POST',
        {
          slug,
          name: 'I18N Bergpreis 2027',
          startsOn: '2027-06-01',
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
      await call('/admin/events/' + event.id + '/consents', 'PUT', {
        terms: (['de', 'en'] as const).map((language) => {
          const text =
            language === 'de'
              ? 'Ich akzeptiere die Teilnahmebedingungen des Bergpreises.'
              : 'I accept the hill climb participation terms.';
          return {
            key: 'participation',
            version: '1',
            language,
            text,
            hash: createHash('sha256').update(text).digest('hex'),
            required: true,
          };
        }),
      });
      await call('/admin/events/' + event.id + '/transitions', 'POST', {
        status: 'open',
      });
      await page.goto('/events/' + slug + '/register');
      if (locale === 'en')
        await page
          .getByRole('button', { name: 'English', exact: true })
          .click();
      const text =
        locale === 'de'
          ? {
              first: 'Vorname',
              last: 'Nachname',
              email: 'Kontakt-E-Mail',
              birth: 'Geburtsdatum',
              klass: 'Klasse',
              make: 'Hersteller',
              model: 'Modell',
              next: 'Weiter',
              heading: 'Bitte prüfe deine Angaben',
              error: 'Bitte bestätige alle erforderlichen Bedingungen.',
              fieldError: 'Bitte bestätige diesen Punkt.',
            }
          : {
              first: 'First name',
              last: 'Last name',
              email: 'Contact email',
              birth: 'Date of birth',
              klass: 'Class',
              make: 'Make',
              model: 'Model',
              next: 'Continue',
              heading: 'Please check your details',
              error: 'Please accept all required terms.',
              fieldError: 'Please confirm this item.',
            };
      await page
        .getByRole('combobox', { name: text.klass, exact: true })
        .selectOption(klass.id);
      await page.getByRole('button', { name: text.next, exact: true }).click();
      await page.getByLabel(text.first, { exact: true }).fill('Lena');
      await page.getByLabel(text.last, { exact: true }).fill('Muster');
      await page
        .getByLabel(text.email, { exact: true })
        .fill(slug + '@example.test');
      await page.getByLabel(text.birth, { exact: true }).fill('1990-06-15');
      await page.getByRole('button', { name: text.next, exact: true }).click();
      await page.getByLabel(text.make, { exact: true }).fill('Opel');
      await page.getByLabel(text.model, { exact: true }).fill('Kadett');
      await page.getByRole('button', { name: text.next, exact: true }).click();
      await page.getByRole('button', { name: text.next, exact: true }).click();
      const summary = page.getByRole('alert');
      await expect(
        summary.getByRole('heading', { name: text.heading, exact: true }),
      ).toBeVisible();
      await expect(
        summary.getByText(text.error, { exact: true }),
      ).toBeVisible();
      const consent = page.getByRole('checkbox');
      const consentLabel =
        locale === 'de'
          ? 'Ich akzeptiere die Teilnahmebedingungen des Bergpreises.'
          : 'I accept the hill climb participation terms.';
      const errorLink = summary.getByRole('link', {
        name: consentLabel + ': ' + text.fieldError,
        exact: true,
      });
      await expect(errorLink).toBeVisible();
      const errorId = await consent.getAttribute('aria-describedby');
      expect(errorId).toBeTruthy();
      await expect(page.locator(`[id="${errorId}"]`)).toHaveText(
        text.fieldError,
      );
      await expect(consent).toHaveAttribute('aria-invalid', 'true');
      await errorLink.click();
      await expect(consent).toBeFocused();
      mkdirSync('packages/app/test-results/i18n', { recursive: true });
      for (const width of [1440, 390]) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        await page.getByRole('alert').scrollIntoViewIfNeeded();
        await expect(page.getByRole('alert')).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path:
            'packages/app/test-results/i18n/validation-' +
            locale +
            '-' +
            width +
            '.png',
          fullPage: true,
        });
      }
      for (const consent of await page.getByRole('checkbox').all())
        await consent.check();
      await page.getByRole('button', { name: text.next, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(
        page.getByRole('button', {
          name: locale === 'de' ? 'Nennung absenden' : 'Submit registration',
          exact: true,
        }),
      ).toBeVisible();
    },
  );
}
