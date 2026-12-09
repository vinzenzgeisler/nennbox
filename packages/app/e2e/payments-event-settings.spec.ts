import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import {
  adminApiHeaders,
  openEventSetup,
  signInAsAdmin,
} from './support/admin-session.js';

const api = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';

// Two owner requirements of the payment area (#285) in the browser (#299):
// 1. an event cannot be opened without a payment method,
// 2. removing a payment method is guided: the server's 409 becomes an impact dialog and only
//    the confirmed retry (?confirm=payment-change) is saved.
// Both specs create their own event and leave the shared demo event alone.

type Call = (path: string, method: string, data?: unknown) => Promise<unknown>;

async function prepare(page: Page, request: APIRequestContext) {
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  const headers = await adminApiHeaders(page.context());
  const call: Call = async (path, method, data) => {
    const response = await request.fetch(`${api}${path}`, {
      method,
      headers: { ...headers, 'content-type': 'application/json' },
      ...(data === undefined ? {} : { data }),
    });
    expect(
      response.ok(),
      `${method} ${path}: ${await response.text()}`,
    ).toBeTruthy();
    return response.json();
  };
  // The bank account is organization-wide; the same account as the other specs is no change.
  await call('/admin/organization/payment-recipient', 'PUT', {
    accountName: 'Rallye Club',
    iban: 'DE89370400440532013000',
    bic: 'COBADEFFXXX',
  });
  const suffix = randomUUID().slice(0, 8);
  const name = `Zahlungsarten ${suffix}`;
  const event = (await call('/admin/events', 'POST', {
    slug: `zahlungsarten-${suffix}`,
    name,
    startsOn: '2027-06-01',
    endsOn: '2027-06-02',
  })) as { id: string };
  const klass = (await call(`/admin/events/${event.id}/classes`, 'POST', {
    name: 'Rallye',
    code: 'RAL',
    vehicleType: 'car',
    sortOrder: 0,
    maxParticipants: null,
    closed: false,
  })) as { id: string };
  await call(`/admin/events/${event.id}/pricing/${klass.id}`, 'PUT', {
    baseCents: 5000,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  const terms = 'Ich akzeptiere die Teilnahmebedingungen des Zahlungstests.';
  await call(`/admin/events/${event.id}/consents`, 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text: terms,
        hash: createHash('sha256').update(terms).digest('hex'),
        required: true,
      },
    ],
  });
  return { call, event, name };
}

async function openSetupOf(page: Page, name: string) {
  await openEventSetup(page);
  await page
    .getByRole('combobox', {
      name: 'Gespeicherte Veranstaltung bearbeiten',
      exact: true,
    })
    .selectOption({ label: name });
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
}

test('refuses to open an event without a payment method and opens it once one is offered', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { call, event, name } = await prepare(page, request);
  // No transfer, no online payment: nothing to pay with.
  await call(`/admin/events/${event.id}/registration-form-config`, 'PUT', {
    payments: { onlineEnabled: false, onlineMethods: [], bankTransfer: false },
  });
  await openSetupOf(page, name);
  const lifecycle = page.getByRole('region', { name: 'Lebenszyklus' });
  await expect(lifecycle.getByRole('status')).toHaveText('Entwurf');

  const refused = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/admin/events/${event.id}/transitions`) &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Speichern und Nennung öffnen' })
    .click();
  expect((await refused).status()).toBe(409);
  await expect(
    page.getByText(/Zum Öffnen muss mindestens eine Zahlungsart eingerichtet/),
  ).toBeVisible();
  await expect(lifecycle.getByRole('status')).toHaveText('Entwurf');
  expect(
    ((await call(`/admin/events/${event.id}`, 'GET')) as { status: string })
      .status,
  ).toBe('draft');

  // Offering the transfer (the organization has a bank account) lifts the block.
  const settings = page.locator('#event-setup-organizer');
  await settings.getByLabel('Überweisung anbieten').check();
  await settings
    .getByRole('button', {
      name: 'Zahlungseinstellungen speichern',
      exact: true,
    })
    .click();
  await expect(
    settings.getByText('Zahlungseinstellungen gespeichert.', { exact: true }),
  ).toBeVisible();
  const opened = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/admin/events/${event.id}/transitions`) &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Speichern und Nennung öffnen' })
    .click();
  expect((await opened).status()).toBe(200);
  await expect(lifecycle.getByRole('status')).toHaveText('Nennung geöffnet');
});

test('guides the removal of a payment method: impact dialog, cancel saves nothing, confirm saves', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { call, event, name } = await prepare(page, request);
  const configPath = `/admin/events/${event.id}/registration-form-config`;
  await call(configPath, 'PUT', {
    payments: { onlineEnabled: false, onlineMethods: [], bankTransfer: true },
  });

  // A new event has no open invoices, so the server would not ask. The server's own answer for
  // an event in its paying phase (see payment-method-guard.ts) is served for every unconfirmed
  // save; the confirmed retry goes to the real server and is recorded here.
  const confirmed: string[] = [];
  const unconfirmed: string[] = [];
  await page.route(new RegExp(`${configPath}(\\?.*)?$`), async (route) => {
    const request = route.request();
    if (request.method() !== 'PUT') return route.continue();
    if (new URL(request.url()).searchParams.get('confirm') !== null) {
      confirmed.push(request.url());
      return route.continue();
    }
    unconfirmed.push(request.url());
    return route.fulfill({
      status: 409,
      json: {
        error: 'payment-change-confirmation-required',
        preview: {
          removed: ['transfer'],
          accountChanged: false,
          impact: { openInvoices: 3, participants: 2, pendingCheckouts: 1 },
          eventIds: [event.id],
          needsConfirmation: true,
        },
      },
    });
  });

  await openSetupOf(page, name);
  const settings = page.locator('#event-setup-organizer');
  const transfer = settings.getByLabel('Überweisung anbieten');
  await expect(transfer).toBeChecked();
  await transfer.uncheck();
  const save = settings.getByRole('button', {
    name: 'Zahlungseinstellungen speichern',
    exact: true,
  });
  const dialog = page.getByRole('dialog', {
    name: 'Zahlungsart wirklich ändern?',
  });

  // Cancel: the dialog names the people concerned, nothing is saved.
  await save.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    'Die Änderung betrifft 3 offene Rechnung(en) von 2 Zahler(n), 1 Online-Zahlung(en) laufen gerade.',
  );
  await expect(dialog).toContainText('Die Änderung wird protokolliert.');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    settings.getByText('Zahlungseinstellungen gespeichert.'),
  ).toHaveCount(0);
  expect(confirmed).toEqual([]);
  const stored = (await call(configPath, 'GET')) as {
    config: { payments?: { bankTransfer?: boolean } };
  };
  expect(stored.config.payments?.bankTransfer).toBe(true);

  // Confirm: exactly the confirmed retry reaches the server and is saved.
  await save.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Änderung bestätigen' }).click();
  await expect(
    settings.getByText('Zahlungseinstellungen gespeichert.', { exact: true }),
  ).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(unconfirmed).toHaveLength(2);
  expect(confirmed).toHaveLength(1);
  expect(new URL(confirmed[0]!).searchParams.get('confirm')).toBe(
    'payment-change',
  );
  const after = (await call(configPath, 'GET')) as {
    config: { payments?: { bankTransfer?: boolean } };
  };
  expect(after.config.payments?.bankTransfer).toBe(false);
});
