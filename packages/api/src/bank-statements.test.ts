import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type MembershipRole,
} from '@nennbox/core';
import { registerBankStatementRoutes } from './routes/bank-statements.js';
import type { ApiRoutesContext } from './routes/context.js';
import { requestBodyLimit } from './request-body-limit.js';

const event = '20000000-0000-4000-8000-000000000001';
const line = '20000000-0000-4000-8000-000000000002';
const invoice = '20000000-0000-4000-8000-000000000003';
const base = `/admin/events/${event}/payments/bank`;
const fixture = (name: string) =>
  readFileSync(
    new URL(`../../core/src/fixtures/bank/${name}`, import.meta.url),
  );

function setup(role: MembershipRole = 'cashier', transfer = true) {
  const app = new Hono();
  app.use('*', requestBodyLimit);
  const ctx = createRequestContext({
    deploymentMode: 'cloud',
    organizationId: organizationId('10000000-0000-4000-8000-000000000001'),
    permissions: permissionsForRole(role),
    capabilities: new Set(),
    correlationId: 'test',
    subject: { issuer: 'test', subject: 'kasse' },
  });
  const bank = {
    knownCount: vi.fn(async () => 1),
    importLines: vi.fn(async () => ({
      importId: line,
      added: 1,
      duplicates: 0,
      skipped: 0,
    })),
    list: vi.fn(async () => ({
      counts: {},
      openCents: 0,
      items: [],
      total: 0,
    })),
    confirm: vi.fn(async () => ({ ok: true as const, paymentId: line })),
    ignore: vi.fn(async () => ({ ok: true as const })),
    reopen: vi.fn(async () => ({ ok: true as const })),
  };
  registerBankStatementRoutes({
    app,
    deps: {
      paymentsArea: {
        bank,
        activeMethods: async () => ({
          transfer,
          online: false,
          onsite: false,
        }),
      },
    },
    requireMember: async (_request: Request, permission?: string) =>
      !permission || ctx.permissions.has(permission)
        ? { ok: true, context: ctx }
        : { ok: false, status: 403, error: 'Forbidden' },
  } as unknown as ApiRoutesContext);
  return { app, bank };
}
const upload = (name: string, mapping?: unknown, bytes?: Uint8Array) => {
  const form = new FormData();
  form.set('file', new File([Uint8Array.from(bytes ?? fixture(name))], name));
  if (mapping) form.set('mapping', JSON.stringify(mapping));
  return { method: 'POST', body: form };
};
const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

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
