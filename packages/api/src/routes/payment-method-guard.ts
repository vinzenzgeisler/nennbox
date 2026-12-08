import type { RequestContext, PaymentsAreaRepository } from '@nennbox/core';

export type MethodChange = Parameters<
  PaymentsAreaRepository['previewMethodChange']
>[1];

/**
 * Removing a payment method or changing the bank account while people still have to pay is
 * guided (#285): without `?confirm=payment-change` the request is answered with 409 and the
 * affected open invoices; with it the change is recorded in the audit trail after it was applied.
 */
export async function guardMethodChange(
  repository: PaymentsAreaRepository,
  ctx: RequestContext,
  request: Request,
  change: MethodChange,
): Promise<{ block: Response } | { confirmed: boolean }> {
  const preview = await repository.previewMethodChange(ctx, change);
  if (!preview.needsConfirmation) return { confirmed: false };
  if (new URL(request.url).searchParams.get('confirm') !== 'payment-change')
    return {
      block: Response.json(
        { error: 'payment-change-confirmation-required', preview },
        { status: 409 },
      ),
    };
  return { confirmed: true };
}
