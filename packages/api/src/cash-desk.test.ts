import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type MembershipRole,
} from '@nennbox/core';
import { registerCashDeskRoutes } from './routes/cash-desk.js';
import type { ApiRoutesContext } from './routes/context.js';
const event = '20000000-0000-4000-8000-000000000001';
const session = '20000000-0000-4000-8000-000000000002';
const path = `/admin/events/${event}/payments/cash`;
function setup(role: MembershipRole = 'cashier', failure?: string) {
  const app = new Hono();
  const ctx = createRequestContext({
    deploymentMode: 'cloud',
    organizationId: organizationId('10000000-0000-4000-8000-000000000001'),
    permissions: permissionsForRole(role),
    capabilities: new Set(),
    correlationId: 'test',
    subject: { issuer: 'test', subject: 'cashier' },
  });
  const call = vi.fn(async () => {
    if (failure) throw new Error(failure);
    return { id: session };
  });
  const cash = {
    reports: vi.fn(async () => ({ sessions: [] })),
    list: vi.fn(async () => ({ sessions: [] })),
    open: call,
    book: call,
    close: call,
  };
  registerCashDeskRoutes({
    app,
    deps: {
      paymentsArea: { cash, overview: async () => ({ currency: 'EUR' }) },
    },
    requireMember: async (_request: Request, permission?: string) =>
      !permission || ctx.permissions.has(permission)
        ? { ok: true, context: ctx }
        : { ok: false, status: 403, error: 'Forbidden' },
  } as unknown as ApiRoutesContext);
  return { app, call, cash };
}
const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
describe('cash station HTTP contract', () => {
  for (const role of [
    'admin',
    'cashier',
    'office',
    'viewer',
    'scrutineer',
  ] as const) {
    it(`enforces payment:write for ${role}`, async () => {
      const { app, call } = setup(role);
      const allowed = role === 'admin' || role === 'cashier';
      expect((await app.request(path)).status).toBe(allowed ? 200 : 403);
      expect((await app.request(path, post({ label: 'Kasse 1' }))).status).toBe(
        allowed ? 201 : 403,
      );
      expect(call).toHaveBeenCalledTimes(allowed ? 1 : 0);
    });
  }
  it('passes verified actor and rejects malformed cents/IDs/extra fields', async () => {
    const { app, call } = setup();
    expect(
      (
        await app.request(
          `${path}/${session}/book`,
          post({ invoiceId: event, method: 'cash', expectedOpenCents: 10000 }),
        )
      ).status,
    ).toBe(201);
    expect(call.mock.calls[0]?.slice(1)).toEqual([
      event,
      session,
      'test#cashier',
      { invoiceId: event, method: 'cash', expectedOpenCents: 10000 },
    ]);
    for (const expectedOpenCents of [0, -1, 1.5, '100', 2147483648]) {
      expect(
        (
          await app.request(
            `${path}/${session}/book`,
            post({ invoiceId: event, method: 'cash', expectedOpenCents }),
          )
        ).status,
      ).toBe(400);
    }
    expect(
      (
        await app.request(
          `${path}/${session}/close`,
          post({ countedCashCents: 0, actor: 'other' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (await app.request(`${path}/bad/close`, post({ countedCashCents: 0 })))
        .status,
    ).toBe(404);
  });
  for (const reason of [
    'conflict',
    'archived',
    'closed',
    'disabled',
    'not_found',
  ]) {
    it(`maps ${reason} without a server error`, async () => {
      const { app } = setup('cashier', reason);
      const response = await app.request(
        `${path}/${session}/close`,
        post({ countedCashCents: 0 }),
      );
      expect(response.status).toBe(reason === 'not_found' ? 404 : 409);
      if (reason !== 'not_found')
        expect(await response.json()).toMatchObject({ reason });
    });
  }
});

it('accepts a non-negative integer opening float, defaulting to zero', async () => {
  const { app, call } = setup();
  for (const openingCashCents of [-1, 0.1, '100', 2147483648])
    expect(
      (await app.request(path, post({ label: 'Nord', openingCashCents })))
        .status,
    ).toBe(400);
  expect(
    (await app.request(path, post({ label: 'Nord', openingCashCents: 2000 })))
      .status,
  ).toBe(201);
  expect(call.mock.calls.at(-1)?.slice(-2)).toEqual(['Nord', 2000]);
  await app.request(path, post({ label: 'Nord' }));
  expect(call.mock.calls.at(-1)?.slice(-2)).toEqual(['Nord', 0]);
});
it.each(['admin', 'cashier', 'office', 'viewer'] as const)(
  'gates event reports for %s',
  async (role) => {
    const { app, cash } = setup(role);
    const allowed = role === 'admin' || role === 'cashier';
    expect((await app.request(`${path}/reports`)).status).toBe(
      allowed ? 200 : 403,
    );
    expect(cash.reports).toHaveBeenCalledTimes(allowed ? 1 : 0);
  },
);

it('downloads a closed event-wide PDF, including an anonymized actor', async () => {
  const { app, cash } = setup('admin');
  cash.reports.mockResolvedValue({
    sessions: [
      {
        id: session,
        label: 'Anonymisierte Kasse',
        actor: 'retention:123',
        openedAt: '2026-12-11T09:00:00Z',
        closedAt: '2026-12-11T12:00:00Z',
        openingCashCents: 2000,
        cashCents: 11000,
        cardCents: 0,
        countedCashCents: 11000,
        differenceCents: 0,
        payments: [],
      },
    ],
  } as never);
  const response = await app.request(`${path}/${session}/report.pdf`);
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('application/pdf');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect((await response.text()).startsWith('%PDF')).toBe(true);
  expect(cash.reports).toHaveBeenCalledWith(expect.anything(), event);
  expect(cash.list).not.toHaveBeenCalled();
});
it('never exposes a missing or unauthorized PDF', async () => {
  expect(
    (await setup('viewer').app.request(`${path}/${session}/report.pdf`)).status,
  ).toBe(403);
  expect(
    (await setup('admin').app.request(`${path}/${session}/report.pdf`)).status,
  ).toBe(404);
});
