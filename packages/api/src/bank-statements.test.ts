import { describe, expect, it } from 'vitest';
import {
  base,
  line,
  invoice,
  setup,
  upload,
  post,
} from './bank-statements-test-fixture.js';

describe('bank statement HTTP contract', () => {
  it.each(['admin', 'cashier', 'office', 'viewer', 'scrutineer'] as const)(
    'checks permissions for %s',
    async (role) => {
      const { app, bank } = setup(role);
      const write = role === 'admin' || role === 'cashier';
      expect((await app.request(base)).status).toBe(write ? 200 : 403);
      expect(
        (await app.request(`${base}/import`, upload('camt053-v08.xml'))).status,
      ).toBe(write ? 201 : 403);
      expect(
        (
          await app.request(
            `${base}/lines/${line}/confirm`,
            post({ invoiceId: invoice }),
          )
        ).status,
      ).toBe(write ? 200 : 403);
      expect(
        (await app.request(`${base}/lines/${line}/reopen`, post({}))).status,
      ).toBe(write ? 200 : 403);
      expect(bank.importLines).toHaveBeenCalledTimes(write ? 1 : 0);
      expect(bank.confirm).toHaveBeenCalledTimes(write ? 1 : 0);
    },
  );

  it('previews a CAMT file with counts and duplicates and imports with the verified actor', async () => {
    const { app, bank } = setup();
    const preview = await app.request(
      `${base}/preview`,
      upload('camt053-v08.xml'),
    );
    expect(await preview.json()).toMatchObject({
      format: 'camt053',
      credits: 3,
      skipped: 3,
      duplicates: 1,
      totalCents: 19000,
      needsMapping: false,
    });
    expect(bank.importLines).not.toHaveBeenCalled();
    const response = await app.request(
      `${base}/import`,
      upload('camt053-v08.xml'),
    );
    expect(response.status).toBe(201);
    const input = (bank.importLines.mock.calls[0] as unknown[])[2] as {
      actor: string;
      hashes: string[];
      lines: unknown[];
    };
    expect(input.actor).toBe('test#kasse');
    expect(input.hashes).toHaveLength(3);
    expect(input.lines).toHaveLength(3);
  });

  it('asks for a column mapping when a CSV cannot be read, and takes a chosen one', async () => {
    const { app, bank } = setup();
    const odd = new TextEncoder().encode('a;b;c\n12.05.2026;7,50;Hallo\n');
    const preview = await app.request(
      `${base}/preview`,
      upload('x.csv', undefined, odd),
    );
    expect(await preview.json()).toMatchObject({
      needsMapping: true,
      preview: { headers: ['a', 'b', 'c'] },
    });
    const refused = await app.request(
      `${base}/import`,
      upload('x.csv', undefined, odd),
    );
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ code: 'mapping_required' });
    const mapping = {
      headerRow: 0,
      date: 0,
      amount: 1,
      credit: null,
      remittance: [2],
      payerName: null,
      payerIban: null,
      currency: null,
      bankReference: null,
    };
    expect(
      (await app.request(`${base}/import`, upload('x.csv', mapping, odd)))
        .status,
    ).toBe(201);
    expect(bank.importLines).toHaveBeenCalledTimes(1);
    for (const bad of [
      { ...mapping, date: -1 },
      { ...mapping, amount: null },
      { ...mapping, extra: 1 },
    ])
      expect(
        (await app.request(`${base}/import`, upload('x.csv', bad, odd))).status,
      ).toBe(400);
  });

  it('imports only the Haben lines of an unsigned VR export and accepts the indicator in a chosen mapping (#314 review)', async () => {
    const { app, bank } = setup();
    const response = await app.request(
      `${base}/import`,
      upload('volksbank-soll-haben.csv'),
    );
    expect(response.status).toBe(201);
    const input = (bank.importLines.mock.calls[0] as unknown[])[2] as {
      lines: { amountCents: number }[];
      skipped: number;
    };
    expect(input.lines.map((l) => l.amountCents)).toEqual([9000]);
    expect(input.skipped).toBe(2);
    const chosen = {
      headerRow: 0,
      date: 0,
      amount: 6,
      credit: null,
      remittance: [4],
      payerName: null,
      payerIban: null,
      currency: null,
      bankReference: null,
      indicator: 7,
      status: null,
    };
    expect(
      (
        await app.request(
          `${base}/import`,
          upload('volksbank-soll-haben.csv', chosen),
        )
      ).status,
    ).toBe(201);
    expect(
      (bank.importLines.mock.calls[1] as unknown[])[2] as { lines: unknown[] },
    ).toMatchObject({ lines: [{ amountCents: 9000 }] });
  });
});
