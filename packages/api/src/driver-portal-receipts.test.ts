import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';

const own = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foreign = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const token = 'a'.repeat(43);
const cookie = `driver_portal_session=${token}`;
function setup() {
  const paymentReceipts = vi.fn(async () => [
    {
      id: own,
      amountCents: 5000,
      currency: 'EUR',
      method: 'cash',
      occurredAt: '2026-01-01T00:00:00.000Z',
    },
  ]);
  const receipt = vi.fn(async () => ({
    kind: 'payment' as const,
    receiptNumber: 'B-BBBBBBBB',
    receivedAt: new Date('2026-01-01'),
    amountCents: 5000,
    currency: 'EUR',
    method: 'cash',
    payerName: 'Erika Test',
    eventName: 'Test',
    paymentReference: 'NB-1',
    organizationName: 'Club',
    organizationAddress: null,
    primaryColor: '#112233',
  }));
  const deps = testDeps({
    config: {
      deploymentMode: 'community',
      organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    },
    organizations: { getById: async () => null, update: async () => null },
    events: { listByOrganization: async () => [], getById: async () => null },
    paymentsArea: { receipt },
    driverPortal: {
      session: async (_ctx: unknown, value: string) =>
        value === token ? { groupId: 'own', eventId: 'event' } : null,
      paymentReceipts,
      waitlistOffers: async () => [],
    } as unknown as DriverPortalRepository,
    publicRegistration: testRegistration({}),
  });
  return { app: createApp(deps), receipt, paymentReceipts };
}
describe('participant payment receipts', () => {
  it('lists only the scoped projection and returns the existing receipt PDF', async () => {
    const { app, receipt } = setup();
    const list = await app.request('/public/driver-portal/payment/receipts', {
      headers: { cookie },
    });
    expect(list.status).toBe(200);
    expect((await list.json()).receipts).toHaveLength(1);
    const pdf = await app.request(
      `/public/driver-portal/payment/receipts/${own}/pdf`,
      { headers: { cookie } },
    );
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(pdf.headers.get('cache-control')).toBe('private, no-store');
    expect(
      new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5)),
    ).toBe('%PDF-');
    expect(receipt).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
      own,
    );
  });
  it('rejects another invoice/group payment, malformed IDs and missing sessions before receipt lookup', async () => {
    const { app, receipt } = setup();
    for (const id of [foreign, 'invalid']) {
      expect(
        (
          await app.request(
            `/public/driver-portal/payment/receipts/${id}/pdf`,
            { headers: { cookie } },
          )
        ).status,
      ).toBe(404);
    }
    expect(
      (await app.request(`/public/driver-portal/payment/receipts/${own}/pdf`))
        .status,
    ).toBe(404);
    expect(
      (await app.request('/public/driver-portal/payment/receipts')).status,
    ).toBe(404);
    expect(receipt).not.toHaveBeenCalled();
  });
  it('rejects waitlist offer access without a portal session', async () => {
    const { app } = setup();
    expect(
      (await app.request('/public/driver-portal/waitlist-offers')).status,
    ).toBe(404);
    expect(
      (
        await app.request('/public/driver-portal/waitlist-offers', {
          headers: { cookie },
        })
      ).status,
    ).toBe(200);
  });
});
