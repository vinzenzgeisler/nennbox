import { expect, test } from '@playwright/test';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
for (const width of [1440, 390]) {
  test(
    'ticket queue evidence and controls at ' + width + 'px',
    async ({ page, request }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 1000 });
      await signInAsAdmin(page);
      const headers = {
        ...(await adminApiHeaders(page.context())),
        'content-type': 'application/json',
      };
      const eventsResponse = await request.get(api + '/admin/events', {
        headers,
      });
      expect(eventsResponse.ok()).toBe(true);
      const events = (await eventsResponse.json()) as {
        id: string;
        name: string;
      }[];
      const event = events.find(
        (item) => item.name === 'Historischer Bergpreis 2027',
      )!;
      expect(event).toBeTruthy();
      const subjects = [
        'Frage zur Fahrerlizenz',
        'Startnummer ändern',
        'Beifahrer nachmelden',
        'Bestätigung der Überweisung',
        'Rückfrage zum Haftverzicht',
        'Anreise mit Wohnmobil',
      ];
      const existingResponse = await request.get(
        api + '/admin/tickets?eventId=' + event.id,
        { headers },
      );
      expect(existingResponse.ok()).toBe(true);
      const existing = (await existingResponse.json()) as {
        tickets: { subject: string }[];
      };
      for (const [index, subject] of subjects.entries()) {
        if (existing.tickets.some((ticket) => ticket.subject === subject))
          continue;
        const created = await request.post(api + '/admin/tickets', {
          headers,
          data: {
            eventId: event.id,
            subject,
            body:
              index === 0
                ? 'Reicht eine Kopie meiner Fahrerlizenz aus oder benötigt ihr das Original?'
                : 'Guten Tag, ich habe eine Rückfrage zu meiner Nennung.',
            participantEmail:
              [
                'paul.hagedorn',
                'anja.richter',
                'jonas.weber',
                'miriam.keller',
                'thomas.berger',
                'luisa.neumann',
              ][index] + '@example.test',
          },
        });
        expect(created.status(), await created.text()).toBe(201);
      }
      await page.goto('/app/tickets?eventId=' + event.id);
      if (width === 1440) {
        const queue = page.getByRole('region', {
          name: 'Ticket-Warteschlange',
        });
        await expect(
          queue.getByRole('button', { name: /Frage zur Fahrerlizenz/ }),
        ).toBeVisible();
        if (process.env.ADMIN2_EVIDENCE)
          await page.screenshot({
            path: process.env.ADMIN2_EVIDENCE + '/tickets-after-1440.png',
            fullPage: true,
          });
        await queue
          .getByRole('button', { name: /Frage zur Fahrerlizenz/ })
          .click();
        const preview = page.getByRole('complementary', {
          name: 'Ticket-Vorschau',
        });
        await expect(
          preview.getByRole('heading', { name: 'Frage zur Fahrerlizenz' }),
        ).toBeVisible();
        const separator = page.getByRole('separator', {
          name: 'Vorschaubreite',
        });
        const previous = Number(await separator.getAttribute('aria-valuenow'));
        await separator.focus();
        await page.keyboard.press('ArrowLeft');
        await expect(separator).toHaveAttribute(
          'aria-valuenow',
          String(previous + 20),
        );
        expect(
          await page.evaluate(() =>
            localStorage.getItem('nennbox.preview.width'),
          ),
        ).toBe(String(previous + 20));
        await preview
          .getByRole('combobox', { name: 'Status', exact: true })
          .selectOption('waiting_participant');
        await expect(
          preview.getByText('Gespeichert.', { exact: true }),
        ).toBeVisible();
        const assignee = preview.getByRole('combobox', {
          name: 'Zuständig',
          exact: true,
        });
        const memberId = await assignee
          .locator('option')
          .nth(1)
          .getAttribute('value');
        const memberName = await assignee
          .locator('option')
          .nth(1)
          .textContent();
        expect(memberId).toBeTruthy();
        await assignee.selectOption(memberId!);
        await expect(
          preview.getByRole('button', { name: 'Speichern', exact: true }),
        ).toHaveCount(0);
        await expect(
          preview.getByText('Status: Wartet auf Teilnehmer', { exact: true }),
        ).toBeVisible();
        await expect(
          preview.getByText('Zuständig: ' + memberName, { exact: true }),
        ).toBeVisible();
        await preview
          .getByRole('tab', { name: 'Interne Notiz', exact: true })
          .click();
        await preview
          .getByRole('textbox', { name: /^Interne Notiz/ })
          .fill('Bitte Original bei der Dokumentenabnahme prüfen.');
        await preview.getByRole('button', { name: 'Notiz speichern' }).click();
        await expect(
          preview.getByText(
            'Bitte Original bei der Dokumentenabnahme prüfen.',
            { exact: true },
          ),
        ).toBeVisible();
        await expect(
          preview.getByText('Gespeichert.', { exact: true }),
        ).toBeVisible();
        await expect(
          preview.getByText('Gespeichert.', { exact: true }),
        ).toBeHidden({ timeout: 5000 });
        await expect(page.locator('.nb-ticket-queue-row')).toHaveCount(6);
        for (const row of await page.locator('.nb-ticket-queue-row').all()) {
          const title = await row
            .locator(':scope > span')
            .first()
            .boundingBox();
          const state = await row.locator('.nb-ticket-state').boundingBox();
          const time = await row.locator('time').boundingBox();
          expect(state!.x).toBeGreaterThanOrEqual(title!.x + title!.width - 1);
          expect(time!.y).toBeGreaterThanOrEqual(state!.y + state!.height - 1);
        }
        await expect(
          preview.getByRole('tab', { name: 'Antwort', exact: true }),
        ).toBeInViewport();
        const previewBox = await preview.boundingBox();
        const listBox = await page
          .locator('.nb-ticket-queue-list')
          .boundingBox();
        expect(previewBox!.x).toBeGreaterThanOrEqual(
          listBox!.x + listBox!.width - 1,
        );
        await preview.evaluate((element) => {
          element.scrollTop = 0;
        });
        if (process.env.ADMIN2_EVIDENCE)
          await page.screenshot({
            path:
              process.env.ADMIN2_EVIDENCE + '/ticket-vorschau-after-1440.png',
            fullPage: true,
          });
        await preview
          .getByRole('button', { name: 'Detailseite öffnen' })
          .click();
        await expect(page.locator('.nb-ticket-detail-page')).toBeVisible();
        const detailUrl = page.url();
        await page.reload();
        await expect(
          page.getByRole('heading', { name: 'Frage zur Fahrerlizenz' }),
        ).toBeVisible();
        expect(page.url()).toBe(detailUrl);
        if (process.env.ADMIN2_EVIDENCE)
          await page.screenshot({
            path: process.env.ADMIN2_EVIDENCE + '/ticket-detail-after-1440.png',
            fullPage: true,
          });
        await page
          .getByRole('button', { name: '‹ Zur Warteschlange', exact: true })
          .click();
        await page
          .getByLabel('Tickets suchen', { exact: true })
          .fill('Startnummer');
        await expect(page.locator('.nb-ticket-queue-row')).toHaveCount(1);
        await page.getByLabel('Tickets suchen', { exact: true }).fill('');
        await page.getByRole('tab', { name: 'Meine Tickets' }).click();
        await expect(
          page.getByRole('combobox', { name: 'Zugewiesen', exact: true }),
        ).toBeDisabled();
        await expect(page.locator('.nb-ticket-queue-row')).not.toHaveCount(0);
        await page.getByRole('tab', { name: 'Unzugeordnete E-Mails' }).click();
        await expect(
          page.getByText('Keine ungeklärten E-Mails.'),
        ).toBeVisible();
      } else {
        const list = page.locator('.nb-mobile-tickets');
        await expect(
          list.getByRole('button', { name: /Frage zur Fahrerlizenz/ }).first(),
        ).toBeVisible();
        if (process.env.ADMIN2_EVIDENCE)
          await page.screenshot({
            path: process.env.ADMIN2_EVIDENCE + '/tickets-after-390.png',
            fullPage: true,
          });
        await list
          .getByRole('button', { name: /Frage zur Fahrerlizenz/ })
          .first()
          .click();
        await expect(page.locator('.nb-mobile-ticket-detail')).toBeVisible();
        await expect(page.locator('.nb-mobile-tickets')).toHaveCount(0);
        await page.getByRole('button', { name: 'Zurück zu Tickets' }).click();
        await expect(list).toBeVisible();
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    },
  );
}
