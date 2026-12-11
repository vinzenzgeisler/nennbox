import { describe, expect, it } from 'vitest';
import {
  base,
  line,
  invoice,
  setup,
  upload,
  post,
} from './bank-statements-test-fixture.js';

describe('bank statement HTTP validation', () => {
  it('rejects hostile, oversized and malformed uploads without importing', async () => {
    const { app, bank } = setup();
    const hostile = await app.request(
      `${base}/import`,
      upload('hostile-doctype.xml'),
    );
    expect(hostile.status).toBe(422);
    expect(await hostile.json()).toMatchObject({ code: 'forbidden_xml' });
    const big = new Uint8Array(2_100_000).fill(0x61);
    expect(
      (await app.request(`${base}/import`, upload('big.csv', undefined, big)))
        .status,
    ).toBe(422);
    const huge = new Uint8Array(2_600_000).fill(0x61);
    expect(
      (await app.request(`${base}/import`, upload('huge.csv', undefined, huge)))
        .status,
    ).toBe(413);
    expect(
      (await app.request(`${base}/import`, post({ file: 'x' }))).status,
    ).toBe(400);
    expect(
      (
        await app.request(`${base}/import`, {
          method: 'POST',
          body: new FormData(),
        })
      ).status,
    ).toBe(400);
    expect(bank.importLines).not.toHaveBeenCalled();
  });

  it('is unavailable while bank transfer is not an active payment method', async () => {
    const { app, bank } = setup('cashier', false);
    const response = await app.request(
      `${base}/import`,
      upload('camt053-v08.xml'),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason: 'disabled' });
    expect(bank.importLines).not.toHaveBeenCalled();
  });

  it('validates identifiers and bodies and maps failures to statuses', async () => {
    const { app, bank } = setup();
    expect((await app.request(`/admin/events/nope/payments/bank`)).status).toBe(
      404,
    );
    expect((await app.request(`${base}?bucket=all`)).status).toBe(400);
    expect(
      (
        await app.request(
          `${base}/lines/nope/confirm`,
          post({ invoiceId: invoice }),
        )
      ).status,
    ).toBe(404);
    for (const body of [
      {},
      { invoiceId: 'x' },
      { invoiceId: invoice, amountCents: 1 },
    ])
      expect(
        (await app.request(`${base}/lines/${line}/confirm`, post(body))).status,
      ).toBe(400);
    for (const body of [{}, { reason: '' }, { reason: 'x'.repeat(201) }])
      expect(
        (await app.request(`${base}/lines/${line}/ignore`, post(body))).status,
      ).toBe(400);
    bank.confirm.mockResolvedValueOnce({
      ok: false,
      reason: 'exceeds_open',
    } as never);
    const conflict = await app.request(
      `${base}/lines/${line}/confirm`,
      post({ invoiceId: invoice }),
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: 'Not possible',
      reason: 'exceeds_open',
    });
    bank.confirm.mockResolvedValueOnce({
      ok: false,
      reason: 'not_found',
    } as never);
    expect(
      (
        await app.request(
          `${base}/lines/${line}/confirm`,
          post({ invoiceId: invoice }),
        )
      ).status,
    ).toBe(404);
  });
});
