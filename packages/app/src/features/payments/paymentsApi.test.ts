// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { failureMessage, failureText, paymentsApi } from './paymentsApi.js';

const admin = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock('../../auth.js', () => ({ adminFetch: admin }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const detail = (over: Partial<{ status: string; openCents: number }> = {}) => ({
  receivable: {
    invoiceId: 'inv',
    eventId: 'ev',
    paymentReference: 'NB-1',
    status: 'open',
    payer: { name: 'Max Muster', email: null },
    entries: [],
    currency: 'EUR',
    totalCents: 10000,
    paidCents: 0,
    openCents: 10000,
    dueAt: null,
    overdueDays: null,
    methods: [],
    lastReminder: null,
    reminderCount: 0,
    checkoutPending: false,
    ...over,
  },
  ledger: [],
  reminders: [],
  nextReminderLevel: null,
  cancelledAt: null,
  cancelledReason: null,
  refundIntent: null,
  onlineRefundable: [],
  payLinkAvailable: false,
  canBook: true,
  canRefund: false,
  activeMethods: { transfer: true, onsite: true, online: false },
});
const body = {
  amountCents: 10000,
  method: 'cash' as const,
  reason: 'Bar am Stand',
};

beforeEach(() => admin.mockReset());

describe('failureMessage', () => {
  it('names a missing record instead of the generic text', () => {
    expect(failureMessage(404, { error: 'Not found' })).toMatch(
      /nicht gefunden/,
    );
    expect(failureText('not_found')).toMatch(/nicht gefunden/);
  });

  it('explains refused money input as validation, separate from permission and server errors', () => {
    expect(failureMessage(400, { error: 'Invalid payment' })).toMatch(
      /Betrag muss größer als 0/,
    );
    expect(failureMessage(400, { error: 'Invalid request' })).toMatch(
      /Prozentwert \(0 bis 100\)/,
    );
    expect(failureMessage(403, {})).toMatch(/Berechtigung/);
    expect(failureMessage(401, null)).toMatch(/Anmeldung/);
    expect(failureMessage(500, null)).toMatch(/Server konnte/);
  });

  it('maps named 409 reasons and tells a reasonless 409 to reload', () => {
    expect(failureMessage(409, { reason: 'has_payments' })).toMatch(
      /bereits Zahlungen/,
    );
    expect(failureMessage(409, { reason: 'archived' })).toMatch(
      /archiviert.*weiterhin buchen/,
    );
    expect(failureMessage(409, { reason: 'unknown_thing' })).toBe(
      'Die Aktion war nicht möglich.',
    );
    expect(failureMessage(409, {})).toMatch(/zwischenzeitlich geändert/);
  });
});

describe('paymentsApi.book', () => {
  it('shows the other cashier’s booking and books nothing', async () => {
    admin.mockResolvedValueOnce(json(detail({ openCents: 2500 })));
    const outcome = await paymentsApi.book('inv', body, 10000);
    expect(outcome).toMatchObject({ ok: false });
    expect(outcome.ok === false && outcome.message).toMatch(
      /inzwischen gebucht.*25,00.*nichts gebucht/,
    );
    expect(admin).toHaveBeenCalledTimes(1);
    expect(admin.mock.calls[0]![0]).toBe('/admin/invoices/inv/payment-detail');
  });

  it('refuses booking onto an invoice cancelled in the meantime', async () => {
    admin.mockResolvedValueOnce(
      json(detail({ status: 'cancelled', openCents: 0 })),
    );
    const outcome = await paymentsApi.book('inv', body, 10000);
    expect(outcome.ok === false && outcome.message).toMatch(/storniert/);
    expect(admin).toHaveBeenCalledTimes(1);
  });

  it('books when the open amount is unchanged', async () => {
    admin
      .mockResolvedValueOnce(json(detail()))
      .mockResolvedValueOnce(json({ id: 'pay' }, 201));
    expect(await paymentsApi.book('inv', body, 10000)).toEqual({
      ok: true,
      body: { id: 'pay' },
    });
    const [path, init] = admin.mock.calls[1]!;
    expect(path).toBe('/admin/invoices/inv/book');
    expect(init?.method).toBe('POST');
  });

  it('still tries the booking when the re-read fails and reports the server’s refusal', async () => {
    admin
      .mockResolvedValueOnce(json({}, 500))
      .mockResolvedValueOnce(json({ error: 'Invalid payment' }, 400));
    const outcome = await paymentsApi.book('inv', body, 10000);
    expect(outcome.ok === false && outcome.message).toMatch(
      /Betrag muss größer als 0/,
    );
  });

  it('skips the re-read without an expected amount', async () => {
    admin.mockResolvedValueOnce(json({ error: 'Not found' }, 404));
    const outcome = await paymentsApi.book('inv', body);
    expect(admin).toHaveBeenCalledTimes(1);
    expect(outcome.ok === false && outcome.message).toMatch(/nicht gefunden/);
  });
});

describe('paymentsApi actions', () => {
  it('reports a vanished refund order on adjust', async () => {
    admin.mockResolvedValueOnce(json({ error: 'Not found' }, 404));
    const outcome = await paymentsApi.refundAction('i', 'adjust', {
      percent: 50,
      reason: 'x',
    });
    expect(outcome.ok === false && outcome.message).toMatch(/nicht gefunden/);
  });

  it('reports an unreachable server', async () => {
    admin.mockRejectedValueOnce(new Error('offline'));
    expect(await paymentsApi.cancel('inv', 'Grund')).toEqual({
      ok: false,
      message: 'Der Server ist nicht erreichbar.',
    });
  });
});
