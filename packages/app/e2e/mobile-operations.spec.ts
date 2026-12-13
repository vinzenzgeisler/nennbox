import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { shot, noSideScroll, inThumbZone } from './support/mobile-evidence.js';
import { adminApiHeaders, signInAsAdmin } from './support/admin-session.js';
import { chooseEvent, openTab, sheetHistorySettled } from './support/phone.js';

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
    for (const meta of await basket.locator('.nb-mrow-detail').all()) {
      expect(
        await meta.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await expect(meta).toHaveCSS('overflow', 'visible');
    }
    const primary = page.getByRole('button', {
      name: 'Doppelnennung prüfen',
      exact: true,
    });
    await expect(primary).toBeVisible();
    await expect(primary).toHaveCSS('opacity', '1');
    // The action must paint above the navigation's decorative fade.
    expect(
      await primary.evaluate((el) => {
        const action = el.closest('.nb-detail-action-bar')!;
        const nav = document.querySelector('.nb-float-nav')!;
        return (
          Number(getComputedStyle(action).zIndex) >
          Number(getComputedStyle(nav).zIndex)
        );
      }),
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
    await sheetHistorySettled(page);

    await page.getByRole('textbox', { name: 'Betreff' }).fill('Nur ein Test');
    await page
      .getByRole('textbox', { name: 'Nachricht' })
      .fill('Nicht senden.');
    await noSideScroll(page);
    const barTop = (await page.locator('.nb-detail-action-bar').boundingBox())!
      .y;
    // Scroll to the end of the form, not the outbox below it. Re-measure after async preview layout.
    await expect
      .poll(async () => {
        await page.locator('.nb-message-editor').evaluate((editor, top) => {
          window.scrollBy(0, editor.getBoundingClientRect().bottom - top + 24);
        }, barTop);
        const fields = [
          page.getByRole('button', { name: /^Platzhalter einfügen/ }),
          page.getByLabel('PDF hinzufügen'),
        ];
        const bounds = await Promise.all(
          fields.map((field) => field.boundingBox()),
        );
        return Math.max(...bounds.map((box) => box!.y + box!.height));
      })
      .toBeLessThanOrEqual(barTop);
    await expect(
      page.getByRole('button', { name: /^Platzhalter einfügen/ }),
    ).toBeInViewport();
    await expect(page.getByLabel('PDF hinzufügen')).toBeInViewport();
    await shot(page, 'messages-form-end');
    await page.evaluate(() => window.scrollTo(0, 0));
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

test('phone messages: form end clears the complete fixed action stack', async ({
  browser,
}) => {
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    await gotoArea(page, 'Nachrichten');
    // Reload after event selection: its sheet history must not restore scroll during the geometry check.
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();
    await openTab(page, 'Nachrichten');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nachrichten' }),
    ).toBeVisible();
    const barTop = (await page.locator('.nb-detail-action-bar').boundingBox())!
      .y;
    const clearance = await page
      .locator('.nb-admin-workspace')
      .evaluate((element) =>
        parseFloat(getComputedStyle(element).paddingBottom),
      );
    expect(clearance).toBeGreaterThan(844 - barTop);
    // The form precedes the outbox; scroll its last row above the entire fixed stack.
    await page.locator('.nb-message-editor').evaluate((editor, top) => {
      window.scrollBy({
        top: editor.getBoundingClientRect().bottom - top + 24,
        behavior: 'instant',
      });
    }, barTop);
    for (const field of [
      page.getByRole('button', { name: /^Platzhalter einfügen/ }),
      page.getByLabel('PDF hinzufügen'),
    ]) {
      const box = (await field.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(barTop);
    }
    await shot(page, 'messages-form-end');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
