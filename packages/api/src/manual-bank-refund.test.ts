import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const org = '11111111-1111-4111-8111-111111111111';
const receipt = '33333333-3333-4333-8333-333333333333';
const key = '22222222-2222-4222-8222-222222222222';
function setup(allowed = true, available = true) {
  const refundManual = vi.fn(async () => (available ? { id: key } : null));
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: org },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      authenticator: {
        authenticate: async () => ({
          issuer: 'https://id.example',
          subject: 'office',
        }),
      },
      memberships: {
        resolvePermissions: async () =>
          new Set(allowed ? ['payment:write'] : ['entry:read']),
      },
      payments: {
        refundManual,
        record: async () => null,
        correct: async () => null,
      },
    }),
  );
  const request = (
    amountCents = 1250,
    overrides: Record<string, unknown> = {},
    paymentId = receipt,
  ) =>
    app.request(`/admin/payments/${paymentId}/manual-refunds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountCents,
        reason: 'Bereits überwiesen',
        idempotencyKey: key,
        ...overrides,
      }),
    });
  return { request, refundManual };
}
describe('recording bank refunds without any payment provider', () => {
  it('passes the tenant, actor and exact cents to the ledger', async () => {
    const s = setup();
    expect((await s.request()).status).toBe(201);
    expect(s.refundManual).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: org }),
      expect.objectContaining({
        paymentId: receipt,
        amountCents: 1250,
        actor: 'https://id.example#office',
        idempotencyKey: key,
      }),
    );
  });
  it('passes the bank transfer date without changing the audit clock', async () => {
    const s = setup();
    expect((await s.request(1250, { refundedOn: '2026-12-01' })).status).toBe(
      201,
    );
    expect(s.refundManual).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ refundedOn: '2026-12-01' }),
    );
  });
  it('requires payment permission before accessing any ledger', async () => {
    const s = setup(false);
    expect((await s.request()).status).toBe(403);
    expect(s.refundManual).not.toHaveBeenCalled();
  });
  it('does not accept unavailable receipts or excess refunds', async () => {
    expect((await setup(true, false).request()).status).toBe(409);
  });
  it.each([
    { reason: '   ' },
    { refundedOn: '2026-02-30' },
    { refundedOn: 'invalid' },
    { reason: 'x'.repeat(1001) },
    { idempotencyKey: 'not-a-uuid' },
    { providerPaymentId: 'pi_unexpected' },
  ])('rejects malformed or unexpected input %j', async (overrides) => {
    const s = setup();
    expect((await s.request(1250, overrides)).status).toBe(400);
    expect(s.refundManual).not.toHaveBeenCalled();
  });
  it('rejects invalid receipt IDs before querying PostgreSQL', async () => {
    const s = setup();
    expect((await s.request(1250, {}, 'invalid')).status).toBe(400);
    expect(s.refundManual).not.toHaveBeenCalled();
  });
  it.each([0, -1, 0.1, 2147483648])(
    'rejects invalid cents %s',
    async (amount) => {
      const s = setup();
      expect((await s.request(amount)).status).toBe(400);
      expect(s.refundManual).not.toHaveBeenCalled();
    },
  );
});
