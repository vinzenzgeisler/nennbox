import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { shot, noSideScroll, inThumbZone } from './support/mobile-evidence.js';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { chooseEvent, openTab } from './support/phone.js';
import { openPayments, openPaymentsSection } from './support/payments-area.js';

const api = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
async function gotoArea(page: Page, name: string) {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 60_000 });
  await chooseEvent(page, 'Historischer Bergpreis 2027');
  // Tickets are the second segment under Nachrichten, the rest is in the floating bar (#316).
  if (name === 'Tickets') {
    await openTab(page, 'Nachrichten');
    await page
      .getByRole('group', { name: 'Nachrichten und Tickets' })
      .getByRole('button', { name: /^Tickets/ })
      .click();
  } else await openTab(page, name);
}

async function phoneContext(browser: import('@playwright/test').Browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return { context, page, errors };
}

test('phone payments: subpages, compact rows, booking and reminder in the thumb zone', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    // Demo bank details are absent: explicitly enable the bank destination for this layout case.
    await page.route('**/admin/events/*/payments/overview', async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        json: {
          ...data,
          activeMethods: { ...data.activeMethods, transfer: true },
        },
      });
    });
    await openPayments(page, 390);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByText('Soll · fakturiert')).toBeVisible();
    await noSideScroll(page);
    await shot(page, 'payments-overview');

    // All former areas remain reachable as overview destinations, not a chooser.
    for (const name of [
      'Kontoauszug',
      'Kassenabschlüsse',
      'Fristen und Erinnerungen',
    ])
      await expect(
        page.locator('.nb-mrow-main').filter({ hasText: name }),
      ).toBeVisible();
    await shot(page, 'payments-areas');

    await openPaymentsSection(page, 390, 'Offene Posten');
    const rows = page.locator('.nb-mrow');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(2);
    await expect(page.locator('.nb-app-table')).toHaveCount(0);
    const heights = await rows.evaluateAll((items) =>
      items.map((item) => Math.round(item.getBoundingClientRect().height)),
    );
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(56);
    await noSideScroll(page);
    await shot(page, 'payments-receivables');

    // Filter and sort share one sheet, with the result count on its button.
    await page.getByRole('button', { name: /^Filter und Sortierung/ }).click();
    const filter = page.getByRole('dialog', { name: 'Filter und Sortierung' });
    await expect(
      filter.getByRole('button', { name: /anzeigen$/ }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(filter).toHaveCount(0);

    // Opening an invoice: the actions sit in the sheet's footer, in reach of the thumb.
    await rows.first().getByRole('button').first().click();
    const sheet = page.getByRole('dialog', { name: /^Rechnung(?: |$)/ });
    await expect(sheet.locator('.nb-pay-invoice-summary h3')).toContainText(
      'offen',
    );
    await expect(
      sheet.getByText('Noch keine Buchungen.', { exact: true }),
    ).toHaveCount(0);
    await inThumbZone(page, 'Zahlung buchen');
    await expect(
      sheet
        .getByRole('button', { name: /^Erinnerung \d senden$/ })
        .or(sheet.getByRole('button', { name: 'Rechnung stornieren' }))
        .first(),
    ).toBeVisible();
    await noSideScroll(page);
    await shot(page, 'payments-invoice');
    // The booking form opens and is left again without booking.
    await sheet.getByRole('button', { name: 'Zahlung buchen' }).click();
    const form = page.getByRole('dialog', { name: 'Zahlung buchen' });
    await expect(form.getByLabel('Betrag in Euro')).toBeVisible();
    await form.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(form).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await openPaymentsSection(page, 390, 'Buchungen');
    await expect(rows.first()).toBeVisible();
    await noSideScroll(page);
    await shot(page, 'payments-journal');
    await openPaymentsSection(page, 390, 'Erstattungen');
    await expect(
      page
        .getByRole('heading', { name: /Keine Erstattungen/ })
        .or(rows.first()),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone overview: grouped tasks without phase or filler and no overflow', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    await gotoArea(page, 'Übersicht');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Heute zu tun' }),
    ).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Phasen der Veranstaltung' }),
    ).toHaveCount(0);
    const basket = page.getByRole('region', {
      name: 'Heute zu tun',
      exact: true,
    });
    await expect(basket.locator('.nb-mrow').first()).toBeVisible();
    await expect(basket).not.toContainText('Eine Liste für alles');
    await expect(basket.locator('.nb-workbasket-related')).toHaveCount(0);
    await noSideScroll(page);
    // Everything inside the main column stays inside the screen.
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('main *')].every(
          (node) => node.getBoundingClientRect().right <= window.innerWidth + 1,
        ),
      ),
    ).toBe(true);
    await shot(page, 'overview');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone tickets: compact rows, status sheet, reply and status in the bottom bar', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    const headers = {
      ...(await adminApiHeaders(context)),
      'content-type': 'application/json',
    };
    const events = (await (
      await context.request.get(`${api}/admin/events`, { headers })
    ).json()) as
      | { id: string; name: string }[]
      | { events: { id: string; name: string }[] };
    const list = Array.isArray(events) ? events : events.events;
    const event = list.find(
      (item) => item.name === 'Historischer Bergpreis 2027',
    )!;
    const subject = `Handy-Anfrage ${randomUUID().slice(0, 8)}`;
    const created = await context.request.post(`${api}/admin/tickets`, {
      headers,
      data: {
        eventId: event.id,
        subject,
        body: 'Wo finde ich das Fahrerlager?',
        participantEmail: 'handy-ticket@example.test',
      },
    });
    expect(created.status(), await created.text()).toBeLessThan(300);

    await page.reload();
    await gotoArea(page, 'Tickets');
    const row = page.locator('.nb-mrow', { hasText: subject });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.nb-ticket-list')).toHaveCount(0);
    await expect(row).toContainText('handy-ticket@example.test');
    await noSideScroll(page);
    await shot(page, 'tickets-list');

    // The status filter is a chip with a chooser sheet instead of a select.
    await expect(page.getByRole('combobox', { name: 'Status' })).toHaveCount(0);
    await page.getByRole('button', { name: /^Status: Alle/ }).click();
    const statuses = page.getByRole('dialog', { name: 'Status' });
    await expect(statuses.getByRole('radio')).toHaveCount(4);
    await statuses.getByRole('radio', { name: /^Gelöst|^Erledigt/ }).click();
    await expect(statuses).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await page.getByRole('button', { name: /^Status: / }).click();
    await statuses.getByRole('radio').first().click();
    await expect(row).toBeVisible();

    // Reply and status are in the bar at the bottom; their forms open as sheets.
    await row.getByRole('button').first().click();
    await expect(page.locator('.nb-ticket-thread')).toBeVisible();
    const bar = page.getByRole('region', { name: 'Aktionen zum Ticket' });
    await expect(bar).toBeVisible();
    const reply = bar.getByRole('button').first();
    const box = (await reply.boundingBox())!;
    expect(box.y).toBeGreaterThan(844 / 2);
    await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
    await shot(page, 'ticket-detail');
    await reply.click();
    const replySheet = page.getByRole('dialog');
    await expect(replySheet.getByRole('textbox').first()).toBeVisible();
    await shot(page, 'ticket-reply');
    await page.keyboard.press('Escape');
    await expect(replySheet).toHaveCount(0);
    await bar.getByRole('button').nth(1).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await noSideScroll(page);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone messages: recipients chip, composer, send bar and compact outbox', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    await gotoArea(page, 'Nachrichten');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nachrichten' }),
    ).toBeVisible();
    // Recipients: one chip with the count; the fields live in a sheet.
    const chip = page.getByRole('button', { name: /^Empfänger: \d+/ });
    await expect(chip).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Empfänger', exact: true }),
    ).toHaveCount(0);
    await chip.click();
    const recipients = page.getByRole('dialog', { name: 'Empfänger' });
    await expect(
      recipients.getByRole('combobox', { name: 'Klasse' }),
    ).toBeVisible();
    await shot(page, 'messages-recipients');
    await page.keyboard.press('Escape');
    await expect(recipients).toHaveCount(0);

    // Sending is in the bar above the tab bar, the rest behind "Weitere Aktionen".
    await inThumbZone(page, 'Nachricht senden');
    await expect(
      page.getByRole('button', { name: 'Verifizierung erneut senden' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
    const more = page.getByRole('dialog', { name: 'Weitere Aktionen' });
    await expect(
      more.getByRole('button', { name: 'Offene Zahlungen erinnern' }),
    ).toBeVisible();
    await expect(
      more.getByRole('button', { name: 'Entwurf verwerfen' }),
    ).toBeVisible();
    await shot(page, 'messages-more');
    await page.keyboard.press('Escape');
    await expect(more).toHaveCount(0);

    await page.getByRole('textbox', { name: 'Betreff' }).fill('Nur ein Test');
    await page
      .getByRole('textbox', { name: 'Nachricht' })
      .fill('Nicht senden.');
    await noSideScroll(page);
    await shot(page, 'messages-composer');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone messages: recipients come from the entry list and the composer holds no filler', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    await page.locator('.nb-mrow').first().waitFor({ timeout: 30_000 });
    // Two selected entries are the recipients of the message, nothing else is prefilled.
    await page.locator('summary[aria-label="Aktionen für die Liste"]').click();
    await page.getByRole('menuitem', { name: 'Auswählen' }).click();
    await page.locator('.nb-mrow-main').nth(0).click();
    await page.locator('.nb-mrow-main').nth(1).click();
    await page
      .locator('.nb-select-actions')
      .getByRole('button', { name: 'Nachricht', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nachrichten' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^Empfänger: \d+ · 2 Filter$/ }),
    ).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Betreff' })).toHaveValue(
      '',
    );
    await expect(page.getByRole('textbox', { name: 'Nachricht' })).toHaveValue(
      '',
    );
    // No explanatory prose above the fields; the placeholders sit behind one button.
    await expect(
      page.getByText('Vorlage wählen und für diesen Versand anpassen.'),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /^Platzhalter einfügen/ }),
    ).toBeVisible();
    await noSideScroll(page);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone payments: "Überfällige erinnern" is the main action only on the overdue filter', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    await openTab(page, 'Zahlungen');
    await openPaymentsSection(page, 390, 'Offene Posten');
    await expect(page.locator('.nb-mrow').first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Überfällige erinnern' }),
    ).toHaveCount(0);
    // The overview row "Überfällige Posten" opens the list with the overdue filter on.
    await openPaymentsSection(page, 390, 'Überblick');
    await page.getByRole('button', { name: /Überfällige Posten/ }).click();
    await expect(
      page.getByRole('button', {
        name: 'Filter entfernen: Überfällig oder Teilbezahlt',
      }),
    ).toBeVisible();
    await inThumbZone(page, 'Überfällige erinnern');
    await page.getByRole('button', { name: 'Überfällige erinnern' }).click();
    // It asks first; nothing is sent here.
    const confirm = page.getByRole('dialog', { name: 'Überfällige erinnern?' });
    await expect(confirm).toBeVisible();
    await expect(
      confirm.getByRole('button', { name: 'Erinnerungen senden' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await noSideScroll(page);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
