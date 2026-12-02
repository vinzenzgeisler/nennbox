import { describe, expect, it, vi } from 'vitest';
import { createRequestContext, organizationId } from '@nennbox/core';
import type { ApiDeps } from '../types.js';
import { expireCheckouts } from './entry-checkout-balance.js';

const ctx = createRequestContext({
  deploymentMode: 'community',
  organizationId: organizationId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  correlationId: 'balance-test',
  permissions: new Set(),
  capabilities: new Set(),
});

function fixture(totalCents: number, paidCents = 0) {
  const expireCheckoutSession = vi.fn(
    async (): Promise<'expired' | 'completed'> => 'expired',
  );
  const markSessionsExpired = vi.fn(async () => {});
  const warn = vi.fn();
  const get = vi.fn(async () => ({
    totalCents,
    paidCents,
    openSessions: [
      { id: 'cs_old', amountCents: 8000 },
      { id: 'cs_current', amountCents: 3200 },
    ],
  }));
  const deps = {
    paymentProvider: { expireCheckoutSession },
    checkoutRepository: { get, markSessionsExpired },
    logger: { warn },
  } as unknown as ApiDeps;
  return { deps, expireCheckoutSession, markSessionsExpired, warn, get };
}

describe('checkout expiry after a participation balance change', () => {
  it('keeps only the checkout for the mixed group balance, net of real receipts', async () => {
    const s = fixture(4200, 1000);
    await expireCheckouts(s.deps, ctx, 'invoice');
    expect(s.expireCheckoutSession.mock.calls).toEqual([
      [{ organizationId: ctx.organizationId, sessionId: 'cs_old' }],
    ]);
    expect(s.markSessionsExpired).toHaveBeenCalledWith(ctx, 'invoice', [
      'cs_old',
    ]);
    expect(s.warn).not.toHaveBeenCalled();
  });

  it.each([
    [0, 0],
    [4200, 8000],
  ])(
    'ends all checkouts for a held or overpaid balance (%i, %i)',
    async (total, received) => {
      const s = fixture(total, received);
      await expireCheckouts(s.deps, ctx, 'invoice');
      expect(s.expireCheckoutSession).toHaveBeenCalledTimes(2);
      expect(s.markSessionsExpired).toHaveBeenCalledWith(ctx, 'invoice', [
        'cs_old',
        'cs_current',
      ]);
    },
  );

  it('reports an already completed stale checkout without marking it expired', async () => {
    const s = fixture(0);
    s.expireCheckoutSession.mockResolvedValue('completed');
    await expireCheckouts(s.deps, ctx, 'invoice');
    expect(s.markSessionsExpired).not.toHaveBeenCalled();
    expect(s.warn).toHaveBeenCalledWith(expect.any(String), {
      invoiceId: 'invoice',
      outcome: 'completed',
    });
  });

  it('reports provider failure without fabricating a local expiry', async () => {
    const s = fixture(0);
    s.expireCheckoutSession.mockRejectedValue(new Error('offline'));
    await expireCheckouts(s.deps, ctx, 'invoice');
    expect(s.markSessionsExpired).not.toHaveBeenCalled();
    expect(s.warn).toHaveBeenCalledWith(expect.any(String), {
      invoiceId: 'invoice',
      outcome: 'unavailable',
    });
  });

  it('reads and expires under the invoice lock used by checkout creation', async () => {
    const s = fixture(4200, 1000);
    const repository = s.deps.checkoutRepository!;
    const withInvoiceLock = vi.fn();
    const repositoryLock: NonNullable<
      typeof repository.withInvoiceLock
    > = async (context, id, run) => {
      withInvoiceLock(context, id, run);
      return run(repository);
    };
    await expireCheckouts(
      {
        ...s.deps,
        checkoutRepository: {
          ...repository,
          withInvoiceLock: (...args) => repositoryLock(...args),
        },
      },
      ctx,
      'invoice',
    );
    expect(withInvoiceLock).toHaveBeenCalledWith(
      ctx,
      'invoice',
      expect.any(Function),
    );
    expect(s.get).toHaveBeenCalledTimes(1);
    expect(s.expireCheckoutSession).toHaveBeenCalledTimes(1);
  });

  it('does nothing without an online provider', async () => {
    const s = fixture(0);
    const deps = { ...s.deps };
    delete deps.paymentProvider;
    await expireCheckouts(deps, ctx, 'invoice');
    expect(s.get).not.toHaveBeenCalled();
  });
});
