import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { deriveInvoiceStatus, type RequestContext } from '@nennbox/core';
import type { Database } from '../database.js';
import { rowsOf } from './payments-area-common.js';
import { queueInvoiceNotification } from '../participants/notifications/participant-notification-mail.js';
import { countActiveEntries } from '../entry-group-activity.js';

export type RefundActionResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'not_found' | 'not_actionable' | 'amount_unavailable' | 'invalid';
    };

interface LockedIntent {
  id: string;
  invoice_id: string;
  status: string;
  trigger: string;
  group_id: string;
  total_cents: number;
  invoice_status: string;
  review: boolean;
}

/** The intent under the invoice lock, so no other refund step can run beside the decision. */
async function lockIntent(
  tx: Pick<Database, 'execute'>,
  organizationId: string,
  intentId: string,
): Promise<LockedIntent | null> {
  const [found] = rowsOf<{ invoice_id: string }>(
    await tx.execute(
      sql`select invoice_id from payment_refund_intent where organization_id = ${organizationId} and id = ${intentId}`,
    ),
  );
  if (!found) return null;
  await tx.execute(
    sql`select 1 from invoice where organization_id = ${organizationId} and id = ${found.invoice_id} for update`,
  );
  const [intent] = rowsOf<LockedIntent>(
    await tx.execute(sql`select r.id, r.invoice_id, r.status, r.trigger, i.registration_group_id as group_id,
        i.total_cents, i.status as invoice_status,
        exists (select 1 from payment_refund_reservation v where v.organization_id = r.organization_id and v.intent_id = r.id
          and v.status = 'reserved' and (v.needs_review_at is not null or v.execution_uncertain or v.execution_token is not null)) as review
      from payment_refund_intent r join invoice i on i.organization_id = r.organization_id and i.id = r.invoice_id
      where r.organization_id = ${organizationId} and r.id = ${intentId} for update of r`),
  );
  return intent ?? null;
}

/**
 * A failed intent goes back to "planned" so the next execution takes it up. Intents whose
 * provider call is undecided stay with the office decision in the entry detail.
 */
export async function reopenFailedIntent(
  db: Database,
  ctx: RequestContext,
  intentId: string,
): Promise<RefundActionResult & { invoiceId?: string }> {
  if (!ctx.permissions.has('payment:write')) throw new Error('Forbidden');
  return db.transaction(async (tx) => {
    const intent = await lockIntent(tx, ctx.organizationId, intentId);
    if (!intent) return { ok: false, reason: 'not_found' };
    if (intent.status === 'pending')
      return { ok: true, invoiceId: intent.invoice_id };
    if (
      intent.status !== 'failed' ||
      intent.review ||
      intent.trigger === 'late_payment'
    )
      return { ok: false, reason: 'not_actionable' };
    if ((await countActiveEntries(tx, ctx.organizationId, intent.group_id)) > 0)
      return { ok: false, reason: 'not_actionable' };
    await tx.execute(sql`update payment_refund_intent set status = 'pending', failure = null, updated_at = now()
      where organization_id = ${ctx.organizationId} and id = ${intentId}`);
    return { ok: true, invoiceId: intent.invoice_id };
  });
}

/** The office sets the share to give back, with a reason that stays on the intent. */
export async function adjustIntentPercent(
  db: Database,
  ctx: RequestContext,
  input: { intentId: string; percent: number; reason: string; actor: string },
): Promise<RefundActionResult> {
  if (!ctx.permissions.has('payment:write')) throw new Error('Forbidden');
  if (
    !Number.isInteger(input.percent) ||
    input.percent < 0 ||
    input.percent > 100 ||
    !input.reason.trim()
  )
    return { ok: false, reason: 'invalid' };
  return db.transaction(async (tx) => {
    const intent = await lockIntent(tx, ctx.organizationId, input.intentId);
    if (!intent) return { ok: false, reason: 'not_found' };
    if (
      !['pending', 'failed'].includes(intent.status) ||
      intent.review ||
      intent.trigger === 'late_payment'
    )
      return { ok: false, reason: 'not_actionable' };
    await tx.execute(sql`update payment_refund_intent
      set percent_override = ${input.percent}, override_reason = ${input.reason.trim()}, override_by = ${input.actor},
        status = 'pending', failure = null, updated_at = now()
      where organization_id = ${ctx.organizationId} and id = ${input.intentId}`);
    return { ok: true };
  });
}

/**
 * The money was already given back outside the provider (bank transfer). The ledger gets a
 * negative receipt bound to the provider payment, so what can still be refunded online shrinks
 * by the same amount; the intent is done.
 */
export async function markIntentRefundedManually(
  db: Database,
  ctx: RequestContext,
  input: {
    intentId: string;
    amountCents: number;
    reason: string;
    actor: string;
    refundedOn?: string | undefined;
  },
): Promise<RefundActionResult> {
  if (!ctx.permissions.has('payment:write')) throw new Error('Forbidden');
  if (
    !Number.isSafeInteger(input.amountCents) ||
    input.amountCents <= 0 ||
    !input.reason.trim() ||
    (input.refundedOn !== undefined &&
      !/^\d{4}-\d{2}-\d{2}$/.test(input.refundedOn))
  )
    return { ok: false, reason: 'invalid' };
  return db.transaction(async (tx) => {
    const intent = await lockIntent(tx, ctx.organizationId, input.intentId);
    if (!intent) return { ok: false, reason: 'not_found' };
    if (!['pending', 'failed'].includes(intent.status) || intent.review)
      return { ok: false, reason: 'not_actionable' };
    const payments = rowsOf<{ id: string; refundable: number }>(
      await tx.execute(sql`select provider_payment_id as id, sum(amount_cents)::int as refundable
        from invoice_payment where organization_id = ${ctx.organizationId} and invoice_id = ${intent.invoice_id}
          and provider_payment_id is not null
        group by provider_payment_id having sum(amount_cents) > 0 order by min(occurred_at)`),
    );
    const available = payments.reduce((sum, p) => sum + p.refundable, 0);
    if (input.amountCents > available)
      return { ok: false, reason: 'amount_unavailable' };
    let remaining = input.amountCents;
    let last: string | null = null;
    for (const payment of payments) {
      if (remaining <= 0) break;
      const part = Math.min(remaining, payment.refundable);
      remaining -= part;
      const id = randomUUID();
      last = id;
      await tx.execute(sql`insert into invoice_payment
          (id, organization_id, invoice_id, amount_cents, provider_payment_id, provider_refund_id, method, actor, reason, occurred_at)
        values (${id}, ${ctx.organizationId}, ${intent.invoice_id}, ${-part}, ${payment.id}, ${`manual:${id}`}, 'transfer',
          ${input.actor}, ${input.reason.trim()},
          ${input.refundedOn ? sql`${input.refundedOn + 'T12:00:00Z'}::timestamptz` : sql`now()`})`);
      await tx.execute(sql`insert into invoice_payment_audit_event (organization_id, payment_id, action, actor, reason)
        values (${ctx.organizationId}, ${id}, 'refund_manual', ${input.actor}, ${input.reason.trim()})`);
    }
    const [paid] = rowsOf<{ net: number }>(
      await tx.execute(
        sql`select coalesce(sum(amount_cents), 0)::int as net from invoice_payment where organization_id = ${ctx.organizationId} and invoice_id = ${intent.invoice_id}`,
      ),
    );
    await tx.execute(
      sql`update invoice set status = ${deriveInvoiceStatus(
        intent.total_cents,
        paid?.net ?? 0,
        intent.invoice_status === 'cancelled',
      )} where organization_id = ${ctx.organizationId} and id = ${intent.invoice_id}`,
    );
    await tx.execute(sql`update payment_refund_intent
      set status = 'done', failure = null, refunded_cents = refunded_cents + ${input.amountCents}, updated_at = now()
      where organization_id = ${ctx.organizationId} and id = ${input.intentId}`);
    if (last)
      await queueInvoiceNotification(
        tx as never,
        ctx.organizationId,
        intent.invoice_id,
        {
          templateKey: 'refund',
          idempotencyKey: `refund:${last}`,
          amountCents: input.amountCents,
        },
      );
    return { ok: true };
  });
}
