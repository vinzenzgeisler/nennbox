import { expect, test, type Page } from '@playwright/test';
import { openPayments } from './support/payments-area.js';

// Refund core flow of the payment area (#298): reopen, adjust the share, mark as transferred by
// hand, with the input checks of each dialog. The smoke stack has no payment provider and thus no
// refund orders, so the queue and the three decisions are answered at the network edge with the
// contract's shapes; what is under test is the browser flow (what is enabled, what is sent, what
// the person reads). The server side of the decisions is covered by the integration tests.

type Item = {
  id: string;
  invoiceId: string;
  paymentReference: string;
  payer: { name: string; email: string | null };
  entryLabel: string;
  trigger: 'withdrawn' | 'rejected' | 'late_payment';
  status: 'planned' | 'executing' | 'failed' | 'done';
  failure: string | null;
  percent: number | null;
  percentOverride: number | null;
  overrideReason: string | null;
  paidOnlineCents: number;
  plannedCents: number | null;
  refundedCents: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  canExecute: boolean;
  canMarkManual: boolean;
  canAdjust: boolean;
};

const item = (over: Partial<Item> = {}): Item => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  invoiceId: '00000000-0000-4000-8000-0000000000b1',
  paymentReference: 'NB-REFUND-1',
  payer: { name: 'Erika Beispiel', email: 'erika@example.test' },
  entryLabel: '#12 Erika Beispiel',
  trigger: 'withdrawn',
  status: 'planned',
  failure: null,
  percent: 100,
  percentOverride: null,
  overrideReason: null,
  paidOnlineCents: 12000,
  plannedCents: 12000,
  refundedCents: 0,
  currency: 'EUR',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  canExecute: false,
  canMarkManual: false,
  canAdjust: false,
  ...over,
});

type Call = { action: string; body: Record<string, unknown> };
type Decide = (call: Call, queue: Item[]) => { status: number; json: unknown };

/** Serves the refund queue and records every decision the page sends. */
async function stubRefunds(page: Page, queue: Item[], decide: Decide) {
  const calls: Call[] = [];
  await page.route(/\/admin\/events\/[^/]+\/payments\/refunds$/, (route) =>
    route.fulfill({ json: { items: queue, providerAvailable: true } }),
  );
  await page.route(
    /\/admin\/payment-refund-intents\/[^/]+\/(reopen|adjust|manual)$/,
    async (route) => {
      const action = route.request().url().split('/').pop() ?? '';
      const call = {
        action,
        body: (route.request().postDataJSON() ?? {}) as Record<string, unknown>,
      };
      calls.push(call);
      const { status, json } = decide(call, queue);
      await route.fulfill({ status, json });
    },
  );
  return calls;
}

async function openRefunds(page: Page) {
  await openPayments(page, 1440);
  await page.getByRole('tab', { name: 'Erstattungen' }).click();
}

const row = (page: Page, reference = 'NB-REFUND-1') =>
  page.getByRole('row').filter({ hasText: reference });

test.use({ viewport: { width: 1440, height: 900 } });

test('reopens a failed refund and shows it as running afterwards', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const failed = item({
    status: 'failed',
    failure: 'Zahlungsanbieter nicht erreichbar',
    canExecute: true,
  });
  const calls = await stubRefunds(page, [failed], (_call, queue) => {
    Object.assign(queue[0]!, {
      status: 'executing',
      failure: null,
      canExecute: false,
    });
    return { status: 200, json: { ok: true } };
  });
  await openRefunds(page);
  const target = row(page);
  await expect(target).toContainText('Fehlgeschlagen');
  await expect(target).toContainText('Zahlungsanbieter nicht erreichbar');
  await target.getByRole('button', { name: 'Erneut ausführen' }).click();
  await expect(target).toContainText('In Ausführung');
  await expect(
    target.getByRole('button', { name: 'Erneut ausführen' }),
  ).toHaveCount(0);
  expect(calls).toEqual([{ action: 'reopen', body: {} }]);
});

test('adjusts the refund share only for 0 to 100 percent and shows the recorded reason', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calls = await stubRefunds(
    page,
    [item({ canAdjust: true })],
    ({ body }, queue) => {
      const percent = Number(body.percent);
      Object.assign(queue[0]!, {
        percentOverride: percent,
        overrideReason: body.reason,
        plannedCents: Math.round((queue[0]!.paidOnlineCents * percent) / 100),
      });
      return { status: 200, json: { ok: true } };
    },
  );
  await openRefunds(page);
  await row(page).getByRole('button', { name: 'Anteil anpassen' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Erstattungsanteil anpassen',
  });
  const percent = dialog.getByLabel('Anteil in Prozent');
  const confirm = dialog.getByRole('button', { name: 'Anpassen' });
  await expect(percent).toHaveValue('100');
  await dialog.getByLabel('Grund').fill('Kulanz nach Rücksprache');
  await expect(confirm).toBeEnabled();

  for (const invalid of ['101', '1000', '-5', '50,5', 'abc', '']) {
    await percent.fill(invalid);
    await expect(confirm, `"${invalid}" is not a valid share`).toBeDisabled();
  }
  await percent.fill('100');
  await expect(confirm).toBeEnabled();
  await percent.fill('40');
  await dialog.getByLabel('Grund').fill('   ');
  await expect(confirm, 'the reason is required').toBeDisabled();
  await dialog.getByLabel('Grund').fill('Kulanz nach Rücksprache');
  expect(calls, 'nothing is sent for invalid input').toEqual([]);

  await confirm.click();
  await expect(dialog).toBeHidden();
  expect(calls).toEqual([
    {
      action: 'adjust',
      body: { percent: 40, reason: 'Kulanz nach Rücksprache' },
    },
  ]);
  await expect(row(page)).toContainText(
    '40 % statt 100 %: Kulanz nach Rücksprache',
  );
  await expect(row(page)).toContainText('48,00');
});

test('marks a refund as transferred by hand, checks the amount and explains a refusal', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calls = await stubRefunds(
    page,
    [item({ canMarkManual: true, plannedCents: 6000, percent: 50 })],
    ({ body }, queue) => {
      // The server refuses more than was paid online.
      if (Number(body.amountCents) > queue[0]!.paidOnlineCents)
        return {
          status: 409,
          json: { error: 'Not possible', reason: 'amount_unavailable' },
        };
      Object.assign(queue[0]!, {
        status: 'done',
        refundedCents: body.amountCents,
        canMarkManual: false,
      });
      return { status: 200, json: { ok: true } };
    },
  );
  await openRefunds(page);
  await row(page).getByRole('button', { name: 'Manuell überwiesen' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Als manuell überwiesen markieren',
  });
  const amount = dialog.getByLabel('Zurücküberwiesener Betrag in Euro');
  const confirm = dialog.getByRole('button', { name: 'Markieren' });
  await expect(amount).toHaveValue('60,00');
  await dialog.getByLabel('Notiz').fill('Überwiesen am 8.12.');
  await expect(confirm).toBeEnabled();

  for (const invalid of ['0', '0,00', 'abc', '12,345', '-3', '']) {
    await amount.fill(invalid);
    await expect(confirm, `"${invalid}" is not an amount`).toBeDisabled();
  }
  expect(calls, 'nothing is sent for invalid input').toEqual([]);

  // More than was paid online: sent, refused by the server, explained, dialog stays open.
  await amount.fill('150,00');
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Der Betrag übersteigt, was online gezahlt wurde.',
  );
  await expect(dialog).toBeVisible();
  expect(calls.map((call) => call.body.amountCents)).toEqual([15000]);

  await amount.fill('60,00');
  await confirm.click();
  await expect(dialog).toBeHidden();
  expect(calls[1]).toEqual({
    action: 'manual',
    body: { amountCents: 6000, reason: 'Überwiesen am 8.12.' },
  });
  await expect(row(page)).toContainText('Erledigt');
  await expect(row(page)).toContainText('60,00');
  await expect(
    row(page).getByRole('button', { name: 'Manuell überwiesen' }),
  ).toHaveCount(0);
});

test('says so when the refund order has vanished in the meantime', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await stubRefunds(page, [item({ canAdjust: true })], () => ({
    status: 404,
    json: { error: 'Not found' },
  }));
  await openRefunds(page);
  await row(page).getByRole('button', { name: 'Anteil anpassen' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Erstattungsanteil anpassen',
  });
  await dialog.getByLabel('Anteil in Prozent').fill('50');
  await dialog.getByLabel('Grund').fill('Test');
  await dialog.getByRole('button', { name: 'Anpassen' }).click();
  await expect(dialog.getByRole('alert')).toContainText('nicht gefunden');
});
