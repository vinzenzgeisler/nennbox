import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { openEventSetup, signInAsAdmin } from './support/admin-session.js';

for (const width of [1440, 1024, 390]) {
  test.describe(`${width}px`, () => {
    test.use({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    test(`event lifecycle, archive and retention at ${width}px`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await signInAsAdmin(page);
      const suffix = randomUUID().slice(0, 8);
      const name = `Archiv Rallye ${suffix}`;
      const terms = 'Ich akzeptiere die Teilnahmebedingungen.';
      const event = await page.evaluate(
        async ({ name, suffix, terms, hash }) => {
          async function call(path: string, method: string, body: unknown) {
            const response = await fetch(path, {
              method,
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            });
            if (!response.ok) throw new Error(await response.text());
            return response.json();
          }
          const day = (offset: number) =>
            new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
          const event = await call('/admin/events/setup', 'POST', {
            event: {
              name,
              slug: `archive-${suffix}`,
              languages: ['de'],
              startsOn: day(7),
              endsOn: day(6),
            },
            classes: [
              {
                name: 'Offene Klasse',
                code: 'OFFEN',
                vehicleType: 'car',
                price: {
                  baseCents: 5000,
                  additionalEntryAdjustmentCents: 0,
                  earlyBirdDeadline: null,
                  earlyBirdDiscountCents: 0,
                },
              },
            ],
            terms: [
              {
                key: 'participation',
                version: '1',
                language: 'de',
                text: terms,
                hash,
                required: true,
              },
            ],
          });
          // A fresh isolated organization needs a real payment method before opening.
          await call('/admin/organization/payment-recipient', 'PUT', {
            accountName: 'Archiv Rallye Club',
            iban: 'DE89370400440532013000',
            bic: 'COBADEFFXXX',
          });
          await call(`/admin/events/${event.id}/transitions`, 'POST', {
            status: 'open',
          });
          return event as { id: string };
        },
        {
          name,
          suffix,
          terms,
          hash: createHash('sha256').update(terms).digest('hex'),
        },
      );
      await page.reload();
      await openEventSetup(page);
      await page
        .getByLabel('Gespeicherte Veranstaltung bearbeiten')
        .selectOption(event.id);
      await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);

      await page
        .getByRole('button', { name: 'Nennung jetzt schließen' })
        .click();
      await page
        .getByRole('button', { name: 'Veranstaltung abschließen', exact: true })
        .click();
      await expect(page.getByRole('dialog')).toContainText(
        'nicht wieder geöffnet',
      );
      await page
        .getByRole('button', { name: 'Endgültig abschließen', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Veranstaltung archivieren', exact: true })
        .click();
      // Archiving now has its own explicit confirmation; retain all archive assertions.
      await expect(page.getByRole('dialog')).toContainText(
        'Zahlungen, Erstattungen und Korrekturen bleiben möglich',
      );
      await page
        .getByRole('button', { name: 'Abbrechen', exact: true })
        .click();
      await expect(
        page.getByRole('button', {
          name: 'Veranstaltung archivieren',
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Veranstaltung archivieren', exact: true })
        .click();
      await page
        .getByRole('button', {
          name: 'Unwiderruflich archivieren',
          exact: true,
        })
        .click();
      await expect(
        page.getByText(
          'Diese Veranstaltung ist archiviert und schreibgeschützt.',
        ),
      ).toBeVisible();
      await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Änderungen speichern', exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', {
          name: 'Als Vorlage für neue Veranstaltung verwenden',
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Daten exportieren', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Gesundheitsdaten löschen am', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Teilnehmerdaten löschen am', { exact: true }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Aufbewahrungsfrist speichern' })
        .click();
      await expect(
        page.getByText('Aufbewahrungsfrist für den Verein gespeichert.'),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: test.info().outputPath(`archive-${width}.png`),
        fullPage: true,
      });
      await page
        .getByRole('button', {
          name: 'Veranstaltung endgültig löschen',
          exact: true,
        })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(
        dialog.getByRole('button', { name: 'Endgültig löschen', exact: true }),
      ).toBeDisabled();
      await dialog
        .getByLabel('Veranstaltungsname zur Bestätigung')
        .fill(name.toLowerCase());
      await expect(
        dialog.getByRole('button', { name: 'Endgültig löschen', exact: true }),
      ).toBeDisabled();
      await dialog.getByLabel('Veranstaltungsname zur Bestätigung').fill(name);
      const deletion = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/admin/events/${event.id}`) &&
          response.request().method() === 'DELETE',
      );
      await dialog
        .getByRole('button', { name: 'Endgültig löschen', exact: true })
        .click();
      expect((await deletion).ok()).toBe(true);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(
        page.locator(`#nb-header-event option[value="${event.id}"]`),
      ).toHaveCount(0);
      await page.goto('/components');
      await page
        .getByRole('heading', {
          name: 'App-Design · Einrichtung und Hilfe',
          exact: true,
        })
        .scrollIntoViewIfNeeded();
      await page.screenshot({
        path: test.info().outputPath(`design-settings-${width}.png`),
      });
    });
  });
}
