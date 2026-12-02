import type { RequestContext } from '@nennbox/core';
import type { ApiDeps } from '../types.js';
import { expireOpenCheckouts } from './invoice-checkout.js';

/** A move to/from waiting changes the payable balance: old checkouts must not stay payable. */
export async function expireCheckouts(
  deps: ApiDeps,
  ctx: RequestContext,
  invoiceId: string | undefined,
): Promise<void> {
  if (!invoiceId || !deps.paymentProvider || !deps.checkoutRepository) return;
  try {
    if (deps.checkoutRepository.withInvoiceLock)
      return deps.checkoutRepository.withInvoiceLock(
        ctx,
        invoiceId,
        (repository) =>
          expireCheckouts(
            { ...deps, checkoutRepository: repository },
            ctx,
            invoiceId,
          ),
      );
    const invoice = await deps.checkoutRepository.get(ctx, invoiceId);
    if (!invoice) return;
    const balance = invoice.totalCents - invoice.paidCents;
    const outdated = invoice.openSessions.filter(
      (session) => balance <= 0 || session.amountCents !== balance,
    );
    if (!outdated.length) return;
    const outcome = await expireOpenCheckouts(
      deps,
      ctx,
      invoiceId,
      outdated.map((s) => s.id),
    );
    if (outcome !== 'expired')
      deps.logger.warn(
        'Checkout balance changed; provider payment may need office review',
        { invoiceId, outcome },
      );
  } catch (error) {
    deps.logger.warn(
      'Outdated checkout could not be ended after entry change',
      { errorName: error instanceof Error ? error.name : 'unknown' },
    );
  }
}
