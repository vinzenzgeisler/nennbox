import { describe, expect, it, vi } from 'vitest';
import { RefundRejectedError } from '@nennbox/core';
import type {
  PaymentProvider,
  PaymentRefundRepository,
  RefundReservation,
} from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const org = '11111111-1111-4111-8111-111111111111';
const key = '22222222-2222-4222-8222-222222222222';
function setup(reservation: RefundReservation) {
  const reserve = vi.fn(async () => reservation);
  const refund = vi.fn(async () => ({ id: 're_1' }));
  const withExecution = vi.fn<PaymentRefundRepository['withExecution']>(
    async (_ctx, _key, run) => run(),
  );
  const rejectReservation = vi.fn(async () => {});
  const recordRefund = vi.fn<PaymentRefundRepository['recordRefund']>(
    async () => 'recorded' as const,
  );
  const noteProviderRefund = vi.fn(async () => {});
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
        resolvePermissions: async () => new Set(['payment:write']),
      },
      paymentRefunds: {
        withExecution,
        rejectReservation,
        reserve,
        recordRefund,
        noteProviderRefund,
        getRefundable: async () => ({
          invoiceId: 'invoice-1',
          providerPaymentId: 'pi_1',
          refundableCents: 4200,
          currency: 'EUR',
        }),
      } as PaymentRefundRepository,
      paymentProvider: { refund } as unknown as PaymentProvider,
    }),
  );
  const request = () =>
    app.request('/admin/invoices/invoice-1/refunds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerPaymentId: 'pi_1',
        amountCents: 2100,
        idempotencyKey: key,
        reason: 'Office refund',
      }),
    });
  return {
    request,
    reserve,
    refund,
    recordRefund,
    noteProviderRefund,
    rejectReservation,
    withExecution,
  };
}

describe('manual refund reservation boundary', () => {
  it('keeps the provider refund id and reports it when the ledger refuses the booking', async () => {
    const s = setup({
      status: 'reserved',
      invoiceId: 'invoice-1',
      providerPaymentId: 'pi_1',
      idempotencyKey: key,
      amountCents: 2100,
      currency: 'EUR',
    });
    s.recordRefund.mockResolvedValueOnce(null);
    const response = await s.request();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'Refund could not be recorded',
      providerRefundId: 're_1',
    });
    expect(s.noteProviderRefund).toHaveBeenCalledWith(
      expect.anything(),
      key,
      're_1',
    );
    // The id is stored before the booking is attempted.
    expect(s.noteProviderRefund.mock.invocationCallOrder[0]!).toBeLessThan(
      s.recordRefund.mock.invocationCallOrder[0]!,
    );
  });

  it('refuses a stale reserved snapshot when the execution claim is lost', async () => {
    const s = setup({
      status: 'reserved',
      invoiceId: 'invoice-1',
      providerPaymentId: 'pi_1',
      idempotencyKey: key,
      amountCents: 2100,
      currency: 'EUR',
    });
    s.withExecution.mockImplementation(async () => null);
    expect((await s.request()).status).toBe(409);
    expect(s.refund).not.toHaveBeenCalled();
    expect(s.recordRefund).not.toHaveBeenCalled();
  });

  it('never transfers when the amount exceeds what is left, and says why', async () => {
    const s = setup({
      status: 'unavailable',
      reason: 'exceeds_available',
      availableCents: 1000,
    });
    const response = await s.request();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'Refund amount unavailable',
      reason: 'exceeds_available',
      availableCents: 1000,
    });
    expect(s.reserve).toHaveBeenCalledOnce();
    expect(s.refund).not.toHaveBeenCalled();
    expect(s.recordRefund).not.toHaveBeenCalled();
  });
  it('explains a flagged retry without calling the provider again', async () => {
    const s = setup({ status: 'needs_review' });
    const response = await s.request();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'Refund needs review',
      reason: 'needs_review',
    });
    expect(s.refund).not.toHaveBeenCalled();
  });
  it('uses the persisted operation and carries its key into atomic ledger completion', async () => {
    const s = setup({
      status: 'reserved',
      invoiceId: 'invoice-1',
      providerPaymentId: 'pi_1',
      amountCents: 2100,
      currency: 'EUR',
      idempotencyKey: key,
    });
    expect((await s.request()).status).toBe(201);
    expect(s.reserve.mock.invocationCallOrder[0]!).toBeLessThan(
      s.refund.mock.invocationCallOrder[0]!,
    );
    expect(s.reserve).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        source: {
          kind: 'manual',
          amountCents: 2100,
          actor: 'https://id.example#office',
          reason: 'Office refund',
        },
      }),
    );
    expect(s.recordRefund).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        reservationKey: key,
        amountCents: 2100,
        providerRefundId: 're_1',
      }),
    );
  });
  it('returns a completed operation without a second provider call', async () => {
    const s = setup({
      status: 'completed',
      amountCents: 2100,
      providerRefundId: 're_existing',
    });
    const response = await s.request();
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      refundId: 're_existing',
      duplicate: true,
    });
    expect(s.refund).not.toHaveBeenCalled();
    expect(s.recordRefund).not.toHaveBeenCalled();
  });
  it('releases an authoritative provider rejection without booking imaginary money', async () => {
    const s = setup({
      status: 'reserved',
      invoiceId: 'invoice-1',
      providerPaymentId: 'pi_1',
      amountCents: 2100,
      currency: 'EUR',
      idempotencyKey: key,
    });
    s.refund.mockRejectedValueOnce(new RefundRejectedError());
    expect((await s.request()).status).toBe(503);
    expect(s.rejectReservation).toHaveBeenCalledWith(expect.anything(), key);
    expect(s.recordRefund).not.toHaveBeenCalled();
  });
});
