import {
  assertEventMutationWritable,
  resolveCanonicalOrigin,
} from '@nennbox/core';
import type { OnlinePaymentMethod, RequestContext } from '@nennbox/core';
import type { ApiDeps } from '../types.js';

export type InvoiceCheckoutResult =
  | {
      readonly status: 201;
      readonly sessionId: string;
      /** For the browser to mount the embedded checkout of this session. */
      readonly clientSecret: string;
      readonly dueAt?: string | null;
    }
  /** 409: an earlier checkout of this invoice was paid or is being paid; no second one is opened. */
  | { readonly status: 400 | 404 | 409 | 503 };

export interface InvoiceCheckoutOptions {
  /** Adds the invoice id to the return URL so the page can read that payment's state. */
  readonly referenceInvoice?: boolean;
}

/** Whether this deployment can start an online payment at all. */
export const onlinePaymentConfigured = (deps: ApiDeps): boolean =>
  Boolean(
    deps.paymentProvider && deps.checkoutRepository && deps.paymentReturnOrigin,
  );

/**
 * Creates a provider checkout for the open balance of one invoice. The amount
 * and return origin come from the ledger and canonical origin, never the request.
 */
export async function createInvoiceCheckout(
  deps: ApiDeps,
  requestContext: RequestContext,
  invoiceId: string,
  returnPath: (eventSlug: string) => string,
  options: InvoiceCheckoutOptions = {},
): Promise<InvoiceCheckoutResult> {
  await assertEventMutationWritable(
    requestContext,
    { kind: 'invoice', id: invoiceId },
    deps.events,
  );
  if (!deps.paymentProvider || !deps.checkoutRepository) return { status: 503 };
  if (!deps.paymentReturnOrigin) return { status: 503 };
  if (deps.checkoutRepository.withInvoiceLock)
    return deps.checkoutRepository.withInvoiceLock(
      requestContext,
      invoiceId,
      (repository) =>
        createInvoiceCheckout(
          { ...deps, checkoutRepository: repository },
          requestContext,
          invoiceId,
          returnPath,
          options,
        ),
    );
  const origin = await resolveCanonicalOrigin(deps.paymentReturnOrigin, {
    deploymentMode: requestContext.deploymentMode,
    organizationId: requestContext.organizationId,
  });
  if (!origin) return { status: 503 };
  const invoice = await deps.checkoutRepository.get(requestContext, invoiceId);
  if (
    invoice &&
    invoice.totalCents <= invoice.paidCents &&
    invoice.openSessions.length
  )
    await expireOpenCheckouts(
      deps,
      requestContext,
      invoice.id,
      invoice.openSessions.map((session) => session.id),
    );
  if (
    !invoice ||
    invoice.status === 'cancelled' ||
    invoice.status === 'paid' ||
    invoice.allEntriesCancelled ||
    invoice.totalCents <= invoice.paidCents
  )
    return { status: 404 };
  // The organizer's restriction; empty leaves the choice to the provider's dashboard.
  if (!invoice.onlineEnabled) return { status: 400 };
  const paymentMethods = invoice.paymentMethods;
  const returnUrl = `${origin}${returnPath(invoice.eventSlug)}?payment=return${
    options.referenceInvoice ? `&invoice=${encodeURIComponent(invoice.id)}` : ''
  }`;
  const amountCents = invoice.totalCents - invoice.paidCents;
  const now = Date.now();
  // "Pay later": an unpaid checkout that still matches amount and methods is resumed.
  let reusable = invoice.openSessions.find(
    (session) =>
      session.amountCents === amountCents &&
      session.paymentMethods !== null &&
      sameMethods(session.paymentMethods, paymentMethods) &&
      (!session.expiresAt || Date.parse(session.expiresAt) > now),
  );
  let resumed: { readonly clientSecret: string } | null = null;
  if (reusable) {
    try {
      resumed = await deps.paymentProvider.resumeCheckoutSession({
        organizationId: requestContext.organizationId,
        sessionId: reusable.id,
      });
    } catch (error) {
      deps.logger.warn('Stripe checkout could not be resumed', {
        errorName: error instanceof Error ? error.name : 'unknown',
      });
      return { status: 503 };
    }
    // Finished meanwhile, or created by an older version without embedded mode.
    if (!resumed) reusable = undefined;
  }
  if (reusable && resumed) {
    const others = invoice.openSessions.filter(
      (session) => session.id !== reusable!.id,
    );
    if (others.length) {
      const result = await expireOpenCheckouts(
        deps,
        requestContext,
        invoice.id,
        others.map((session) => session.id),
      );
      if (result === 'completed') {
        await expireOpenCheckouts(deps, requestContext, invoice.id, [
          reusable.id,
        ]);
        return { status: 409 };
      }
      if (result === 'unavailable') return { status: 503 };
    }
    return {
      status: 201,
      sessionId: reusable.id,
      clientSecret: resumed.clientSecret,
      dueAt: invoice.dueAt ?? null,
    };
  }
  // Anything else open would stay payable at the provider next to the new
  // checkout and could be paid twice, so it ends first. If one of them was
  // already paid, no second checkout is opened.
  const ended = await expireOpenCheckouts(
    deps,
    requestContext,
    invoice.id,
    invoice.openSessions.map((session) => session.id),
  );
  if (ended === 'completed') return { status: 409 };
  if (ended === 'unavailable') return { status: 503 };
  try {
    const session = await deps.paymentProvider.createCheckoutSession({
      organizationId: requestContext.organizationId,
      invoiceId: invoice.id,
      // The sequence keeps a replacement for a cancelled or expired checkout from
      // being answered with the provider's cached, dead session.
      idempotencyKey: `checkout:${invoice.id}:${amountCents}:${invoice.sessionCount}`,
      amountCents,
      currency: invoice.currency,
      description: invoice.eventName ?? invoice.eventSlug,
      ...(invoice.customerEmail
        ? { customerEmail: invoice.customerEmail }
        : {}),
      returnUrl,
      paymentMethods,
      expiresAt: new Date(
        now + (invoice.checkoutLifetimeMinutes ?? 60) * 60_000,
      ).toISOString(),
    });
    await deps.checkoutRepository.createSession(requestContext, invoice.id, {
      id: session.id,
      amountCents,
      paymentMethods,
      expiresAt:
        session.expiresAt ??
        new Date(
          now + (invoice.checkoutLifetimeMinutes ?? 60) * 60_000,
        ).toISOString(),
    });
    return {
      status: 201,
      sessionId: session.id,
      clientSecret: session.clientSecret,
      dueAt: invoice.dueAt ?? null,
    };
  } catch (error) {
    deps.logger.warn('Stripe checkout could not be created', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return { status: 503 };
  }
}

const sameMethods = (
  a: readonly OnlinePaymentMethod[],
  b: readonly OnlinePaymentMethod[],
) => a.length === b.length && a.every((method) => b.includes(method));

export type ExpireCheckoutsResult = 'expired' | 'completed' | 'unavailable';

/**
 * Ends unpaid checkouts at the provider first and marks them locally only
 * afterwards. 'completed' means one of them was already paid: it stays as it is
 * (its webhook books the payment) and the caller must not open another one.
 */
export async function expireOpenCheckouts(
  deps: ApiDeps,
  requestContext: RequestContext,
  invoiceId: string,
  sessionIds: readonly string[],
): Promise<ExpireCheckoutsResult> {
  if (!deps.paymentProvider || !deps.checkoutRepository) return 'unavailable';
  const ended: string[] = [];
  let outcome: ExpireCheckoutsResult = 'expired';
  try {
    for (const sessionId of sessionIds) {
      const result = await deps.paymentProvider.expireCheckoutSession({
        organizationId: requestContext.organizationId,
        sessionId,
      });
      if (result === 'completed') outcome = 'completed';
      else ended.push(sessionId);
    }
  } catch (error) {
    deps.logger.warn('Stripe checkout could not be ended', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    outcome = 'unavailable';
  }
  if (ended.length)
    await deps.checkoutRepository.markSessionsExpired(
      requestContext,
      invoiceId,
      ended,
    );
  return outcome;
}

export type CancelCheckoutResult =
  'cancelled' | 'nothing_pending' | 'completed' | 'unavailable';

/**
 * "Zahlung abbrechen": ends every unpaid checkout of the invoice at the provider,
 * then marks it locally. A checkout that was paid in the meantime stays paid.
 */
export async function cancelInvoiceCheckout(
  deps: ApiDeps,
  requestContext: RequestContext,
  invoiceId: string,
): Promise<CancelCheckoutResult> {
  await assertEventMutationWritable(
    requestContext,
    { kind: 'invoice', id: invoiceId },
    deps.events,
  );
  if (!deps.paymentProvider || !deps.checkoutRepository) return 'unavailable';
  if (deps.checkoutRepository.withInvoiceLock)
    return deps.checkoutRepository.withInvoiceLock(
      requestContext,
      invoiceId,
      (repository) =>
        cancelInvoiceCheckout(
          { ...deps, checkoutRepository: repository },
          requestContext,
          invoiceId,
        ),
    );
  const pending = await deps.checkoutRepository.pendingSessions(
    requestContext,
    invoiceId,
  );
  if (!pending.length) return 'nothing_pending';
  const result = await expireOpenCheckouts(
    deps,
    requestContext,
    invoiceId,
    pending.map((session) => session.id),
  );
  return result === 'expired' ? 'cancelled' : result;
}
