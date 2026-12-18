export interface RefundablePayment {
  readonly invoiceId: string;
  readonly providerPaymentId: string;
  readonly refundableCents: number;
  readonly currency: string;
}

/**
 * What reserving a refund under the invoice lock decided. A reservation fixes
 * the amount and the provider idempotency key: a retry resumes the same
 * operation instead of computing a new amount from a stale snapshot.
 */
export type RefundUnavailableReason =
  | 'exceeds_available'
  | 'invalid_amount'
  | 'invoice_not_found'
  | 'key_conflict'
  | 'closed';

export type RefundReservation =
  | {
      readonly status: 'reserved';
      readonly invoiceId: string;
      readonly providerPaymentId: string;
      readonly idempotencyKey: string;
      readonly amountCents: number;
      readonly currency: string;
    }
  /** Same operation already booked in the ledger; nothing to do any more. */
  | {
      readonly status: 'completed';
      readonly amountCents: number;
      readonly providerRefundId: string | null;
    }
  /** Automatic: the rule's share is already given back or reserved. */
  | { readonly status: 'nothing_due' }
  /**
   * The refund cannot be reserved. `reason` tells the organizer why:
   * `exceeds_available` (more than collected minus refunded minus reserved,
   * with `availableCents` left), `invalid_amount`, `invoice_not_found`,
   * `key_conflict` (the key belongs to another operation) or `closed`
   * (the operation was rejected by the provider or abandoned by the office).
   */
  | {
      readonly status: 'unavailable';
      readonly reason: RefundUnavailableReason;
      readonly availableCents?: number;
    }
  /** Automatic: the group takes part again (or the intent was withdrawn); no money moved. */
  | { readonly status: 'reactivated' }
  /**
   * Automatic: the registration took part again while a reserved refund may
   * already be running at the provider. It is not resumed; the organizer settles it.
   */
  | { readonly status: 'needs_review' };

export interface RefundReservationRequest {
  readonly invoiceId: string;
  readonly providerPaymentId: string;
  readonly idempotencyKey: string;
  /** Manual: exactly this amount. Automatic: derived from the rule inside the lock. */
  readonly source:
    | {
        readonly kind: 'manual';
        readonly amountCents: number;
        readonly actor?: string;
        readonly reason?: string;
      }
    | {
        readonly kind: 'automatic';
        readonly intentId: string;
        readonly percent: number;
      };
}

/** A reserved refund the provider could not settle repeatedly; the office has to resolve it. */
export const MAX_REFUND_ATTEMPTS = 5;

export interface PaymentRefundRepository {
  /** Atomically claim current executable state; exclude abandonment and other
   * executors until provider, booking and error handling have all finished.
   * The connection-bound claim is released on crash, never by a timeout.
   */
  withExecution<T>(
    ctx: import('../context.js').RequestContext,
    key: string,
    run: () => Promise<T>,
  ): Promise<T | null>;
  /**
   * Keeps the provider's refund id on a reservation as soon as the provider
   * executed it, before the ledger booking. If the booking then fails, the
   * office can see which refund exists at the provider and still has to be booked.
   */
  noteProviderRefund?(
    ctx: import('../context.js').RequestContext,
    key: string,
    providerRefundId: string,
  ): Promise<void>;
  /** Release only a provider-confirmed rejected operation, never an ambiguous failure. */
  rejectReservation?(
    ctx: import('../context.js').RequestContext,
    key: string,
  ): Promise<void>;
  /**
   * Counts a failed attempt that is not a definitive rejection. After
   * `MAX_REFUND_ATTEMPTS` the reservation is flagged for review and no longer
   * retried automatically unless its lost claim requires same-key provider confirmation;
   * it keeps blocking its amount and a reactivation.
   */
  recordFailedAttempt?(
    ctx: import('../context.js').RequestContext,
    key: string,
    errorCode: string,
  ): Promise<'retry' | 'needs_review'>;
  /**
   * Office decision for a reservation flagged for review: the refund did not
   * happen at the provider, so the amount is released. Audited with actor and reason.
   */
  abandonReservation?(
    ctx: import('../context.js').RequestContext,
    request: { invoiceId: string; key: string; actor: string; reason: string },
  ): Promise<'abandoned' | 'not_found' | 'not_reviewable'>;
  /** Audited office re-check of the original operation; never releases funds. */
  requestReconciliation?(
    ctx: import('../context.js').RequestContext,
    request: { invoiceId: string; key: string; actor: string; reason: string },
  ): Promise<'scheduled' | 'not_found' | 'not_reviewable'>;
  getRefundable(
    ctx: import('../context.js').RequestContext,
    invoiceId: string,
    providerPaymentId: string,
  ): Promise<RefundablePayment | null>;
  /**
   * Reserves a refund atomically per invoice: what the rule allows, what was
   * already refunded and what other refunds reserved are computed inside the
   * same invoice lock the ledger booking uses. Every refund, manual or
   * automatic, must reserve before it calls the provider.
   */
  reserve(
    ctx: import('../context.js').RequestContext,
    request: RefundReservationRequest,
  ): Promise<RefundReservation>;
  recordRefund(
    ctx: import('../context.js').RequestContext,
    input: RefundablePayment & {
      amountCents: number;
      providerRefundId: string;
      actor: string;
      reason: string;
      /** Idempotency key of the reservation this refund fulfils; completed in the same transaction. */
      reservationKey?: string;
    },
  ): Promise<'recorded' | 'duplicate' | null>;
}

/** Only throw after the provider authoritatively confirms that no refund succeeded. */
export class RefundRejectedError extends Error {
  /** Short provider error code (never a payload), when the provider named one. */
  readonly code: string | undefined;
  constructor(code?: string) {
    super('Refund definitively rejected');
    this.name = 'RefundRejectedError';
    this.code = code;
  }
}
