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
    list: vi.fn(async () => ({ sessions: [] })),
    open: call,
    book: call,
    close: call,
  };
  registerCashDeskRoutes({
    app,
    deps: { paymentsArea: { cash } },
    requireMember: async (_request: Request, permission?: string) =>
      ctx.permissions.has(permission!)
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
