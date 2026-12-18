import { RefundRejectedError } from './payment-provider.js';
import type {
  PaymentProvider,
  PaymentRefundRepository,
} from './payment-provider.js';
import type { RequestContext } from '../context.js';
import { refundPercent } from './refund-policy.js';
import type {
  RefundIntentRepository,
  RefundIntentResult,
} from './refund-policy.js';

const failed = (
  percent: number,
  refundedCents: number,
  failure: string,
): RefundIntentResult => ({
  status: 'failed',
  percent,
  refundedCents,
  failure,
});

/** A short, payload-free code for the failure log of a reserved refund. */
export function errorCodeOf(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  const text =
    typeof code === 'string' && code
      ? code
      : error instanceof Error
        ? error.name
        : 'unknown';
  return text.slice(0, 80);
}

export const AUTOMATIC_REFUND_ACTOR = 'system:refund-policy';

/**
 * Gives back the configured share of every online payment of a cancelled entry.
 * Idempotent: provider calls use keys derived from the intent, and the ledger
 * ignores a refund id it has already recorded.
 */
export async function settleCancellationRefund(
  ctx: RequestContext,
  invoiceId: string,
  deps: {
    intents: RefundIntentRepository;
    refunds: PaymentRefundRepository;
    provider: PaymentProvider;
  },
): Promise<RefundIntentResult | null> {
  const intent = await deps.intents.claim(ctx, invoiceId);
  if (!intent) return null;
  const percent = refundPercent(
    intent.policy,
    intent.trigger,
    intent.cancelledAt,
    intent.eventStartsOn,
  );
  let refundedCents = 0;
  let result: RefundIntentResult;
  if (percent <= 0) {
    result = { status: 'skipped', percent, refundedCents, failure: null };
  } else {
    let stopped: RefundIntentResult | null = null;
    let operationKey: string | null = null;
    try {
      for (const payment of intent.payments) {
        // The amount is decided inside the invoice lock, from the ledger and from
        // what other refunds reserved; the claim's snapshot only names the payments.
        const reservation = await deps.refunds.reserve(ctx, {
          invoiceId: intent.invoiceId,
          providerPaymentId: payment.providerPaymentId,
          idempotencyKey: `auto-refund:${intent.id}:${payment.providerPaymentId}`,
          source: { kind: 'automatic', intentId: intent.id, percent },
        });
        if (reservation.status === 'nothing_due') continue;
        if (reservation.status === 'completed') continue;
        if (reservation.status === 'reactivated') {
          stopped =
            refundedCents > 0
              ? failed(percent, refundedCents, 'reactivated_during_refund')
              : {
                  status: 'skipped',
                  percent,
                  refundedCents,
                  failure: 'registration_reactivated',
                };
          break;
        }
        if (reservation.status === 'needs_review') {
          stopped = failed(percent, refundedCents, 'reactivated_during_refund');
          break;
        }
        if (reservation.status !== 'reserved')
          throw new Error('ledger_rejected');
        const reason = `Automatische Erstattung (${percent} %) bei ${
          intent.trigger === 'withdrawn'
            ? 'Absage durch den Fahrer'
            : 'Ablehnung'
        }`;
        operationKey = reservation.idempotencyKey;
        const executed = await deps.refunds.withExecution(
          ctx,
          operationKey,
          async () => {
            try {
              const refund = await deps.provider.refund({
                idempotencyKey: reservation.idempotencyKey,
                organizationId: ctx.organizationId,
                invoiceId: intent.invoiceId,
                paymentId: reservation.providerPaymentId,
                amountCents: reservation.amountCents,
                reason,
              });
              await deps.refunds.noteProviderRefund?.(
                ctx,
                reservation.idempotencyKey,
                refund.id,
              );
              const recorded = await deps.refunds.recordRefund(ctx, {
                invoiceId: reservation.invoiceId,
                providerPaymentId: reservation.providerPaymentId,
                refundableCents: payment.refundableCents,
                currency: reservation.currency,
                amountCents: reservation.amountCents,
                providerRefundId: refund.id,
                actor: AUTOMATIC_REFUND_ACTOR,
                reason,
                reservationKey: reservation.idempotencyKey,
              });
              if (!recorded) throw new Error('ledger_rejected');
            } catch (error) {
              if (error instanceof RefundRejectedError)
                await deps.refunds.rejectReservation?.(
                  ctx,
                  reservation.idempotencyKey,
                );
              else if (
                (await deps.refunds.recordFailedAttempt?.(
                  ctx,
                  reservation.idempotencyKey,
                  errorCodeOf(error),
                )) === 'needs_review'
              )
                throw new Error('needs_review');
              throw error;
            }
            return true;
          },
        );
        operationKey = null;
        // Another executor or a state transition owns this operation now.
        // Do not finish its intent from our stale claim snapshot.
        if (!executed) return null;
        refundedCents += reservation.amountCents;
      }
      result = stopped ?? {
        status: 'done',
        percent,
        refundedCents,
        failure: null,
      };
    } catch (error) {
      result = failed(
        percent,
        refundedCents,
        error instanceof Error && error.message === 'needs_review'
          ? 'needs_review'
          : error instanceof Error && error.message === 'ledger_rejected'
            ? 'ledger_rejected'
            : error instanceof RefundRejectedError
              ? 'provider_rejected'
              : 'provider_unavailable',
      );
    }
  }
  await deps.intents.finish(ctx, intent.id, result);
  return result;
}
