import { sql } from 'drizzle-orm';
import type { CashDeskRepository, CashSession } from '@nennbox/core';
import type { Database, TransactionDatabase } from '../../database.js';
import { recordPaymentInTransaction } from '../billing-payments.js';
import { loadPaymentSettings } from '../payment-settings.js';
import { eventExists, rowsOf } from '../payments-area-common.js';

type Tx = TransactionDatabase;
export class CashDeskError extends Error {}
function fail(reason: string): never {
  throw new CashDeskError(reason);
}
const sessions = async (
  tx: Pick<Database, 'execute'>,
  org: string,
  event: string,
  actor: string | null,
) =>
  rowsOf<CashSession>(
    await tx.execute(sql`
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'invoiceId',p.invoice_id,'reference',i.payment_reference,'method',p.method,'amountCents',p.amount_cents,'reversedCents',coalesce(r.amount_cents,0),'occurredAt',p.occurred_at) order by p.occurred_at,p.id) filter (where p.id is not null), '[]'::jsonb) as payments,
      s.id, s.label, s.actor, s.opened_at::text as "openedAt", s.closed_at::text as "closedAt",
      s.opening_cash_cents as "openingCashCents",
      coalesce(s.cash_cents, s.opening_cash_cents + coalesce(sum(p.amount_cents + coalesce(r.amount_cents,0)) filter (where p.method = 'cash'), 0), 0)::float8 as "cashCents",
      coalesce(s.card_cents, sum(p.amount_cents + coalesce(r.amount_cents,0)) filter (where p.method = 'card'), 0)::float8 as "cardCents",
      s.counted_cash_cents::float8 as "countedCashCents", s.difference_cents::float8 as "differenceCents"
    from cash_session s
    left join cash_session_payment cp on cp.organization_id = s.organization_id and cp.session_id = s.id
    left join invoice_payment p on p.organization_id = cp.organization_id and p.id = cp.payment_id
    left join invoice_payment r on r.organization_id = p.organization_id and r.reverses_payment_id = p.id
      and (s.closed_at is null or r.id = any(s.closed_reversal_ids))
    left join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
    where s.organization_id = ${org} and s.event_id = ${event} and (${actor}::text is null or s.actor = ${actor})
    group by s.id order by s.opened_at desc`),
  );

async function lockEvent(tx: Tx, org: string, event: string) {
  const [row] = rowsOf<{ status: string }>(
    await tx.execute(sql`
    select status from event where organization_id = ${org} and id = ${event} for share`),
  );
  if (!row) fail('not_found');
  if (row.status === 'archived') fail('archived');
}
async function lockSession(
  tx: Tx,
  org: string,
  event: string,
  id: string,
  actor: string,
) {
  const [row] = rowsOf<{ closed_at: Date | null }>(
    await tx.execute(sql`
    select closed_at from cash_session where organization_id = ${org} and event_id = ${event}
    and id = ${id} and actor = ${actor} for update`),
  );
  if (!row) fail('not_found');
  return row;
}
const assertWrite = (permissions: ReadonlySet<string>) => {
  if (!permissions.has('payment:write')) fail('forbidden');
};

/** Session/event/invoice locks fence closing, archival and competing cashiers. */
export function createCashDeskRepository(db: Database): CashDeskRepository {
  return {
    async reports(ctx, event) {
      if (
        !ctx.permissions.has('payment:refund') &&
        !ctx.permissions.has('role:admin')
      )
        fail('forbidden');
      if (!(await eventExists(db, ctx.organizationId, event))) return null;
      return {
        sessions: (await sessions(db, ctx.organizationId, event, null)).filter(
          (s) => s.closedAt,
        ),
      };
    },
    async list(ctx, event, actor) {
      assertWrite(ctx.permissions);
      if (!(await eventExists(db, ctx.organizationId, event))) return null;
      return { sessions: await sessions(db, ctx.organizationId, event, actor) };
    },
    async open(ctx, event, actor, label, openingCashCents = 0) {
      assertWrite(ctx.permissions);
      if (
        !Number.isSafeInteger(openingCashCents) ||
        openingCashCents < 0 ||
        openingCashCents > 2147483647
      )
        fail('invalid');
      if (!label.trim() || label.trim().length > 80) fail('invalid');
      return db.transaction(async (tx) => {
        await lockEvent(tx, ctx.organizationId, event);
        if (!(await loadPaymentSettings(tx, ctx.organizationId, event))?.onSite)
          fail('disabled');
        // Serialize two open requests by the same actor without aborting on a unique conflict.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${ctx.organizationId + event + actor}, 0))`,
        );
        const opened = rowsOf<{ id: string }>(
          await tx.execute(sql`insert into cash_session (organization_id, event_id, actor, label, opening_cash_cents)
          values (${ctx.organizationId}, ${event}, ${actor}, ${label.trim()}, ${openingCashCents}) on conflict do nothing returning id`),
        );
        if (opened[0])
          await tx.execute(sql`insert into event_payment_audit (organization_id,event_id,action,actor,details)
          values (${ctx.organizationId},${event},'cash_session_opened',${actor},${JSON.stringify({ sessionId: opened[0].id, openingCashCents })}::jsonb)`);
        return (await sessions(tx, ctx.organizationId, event, actor)).find(
          (s) => !s.closedAt,
        )!;
      });
    },
    async book(ctx, event, id, actor, input) {
      assertWrite(ctx.permissions);
      if (
        !Number.isSafeInteger(input.expectedOpenCents) ||
        input.expectedOpenCents <= 0 ||
        !['cash', 'card'].includes(input.method)
      )
        fail('invalid');
      return db.transaction(async (tx) => {
        await lockEvent(tx, ctx.organizationId, event);
        if (
          (await lockSession(tx, ctx.organizationId, event, id, actor))
            .closed_at
        )
          fail('closed');
        if (!(await loadPaymentSettings(tx, ctx.organizationId, event))?.onSite)
          fail('disabled');
        const [invoice] = rowsOf<{ total_cents: number; status: string }>(
          await tx.execute(sql`
          select total_cents, status from invoice where organization_id = ${ctx.organizationId}
          and event_id = ${event} and id = ${input.invoiceId} for update`),
        );
        if (!invoice) fail('not_found');
        const [balance] = rowsOf<{ paid: number }>(
          await tx.execute(sql`
          select coalesce(sum(amount_cents),0)::float8 as paid from invoice_payment
          where organization_id = ${ctx.organizationId} and invoice_id = ${input.invoiceId}`),
        );
        if (
          invoice.status === 'cancelled' ||
          invoice.total_cents - balance!.paid !== input.expectedOpenCents
        )
          fail('conflict');
        const payment = await recordPaymentInTransaction(
          tx,
          ctx,
          input.invoiceId,
          input.expectedOpenCents,
          actor,
          'Kasse vor Ort',
          { method: input.method },
        );
        if (!payment) fail('conflict');
        await tx.execute(sql`insert into cash_session_payment (organization_id,event_id,session_id,payment_id)
          values (${ctx.organizationId},${event},${id},${payment.id})`);
        return { paymentId: payment.id };
      });
    },
    async close(ctx, event, id, actor, counted) {
      assertWrite(ctx.permissions);
      if (!Number.isSafeInteger(counted) || counted < 0 || counted > 2147483647)
        fail('invalid');
      return db.transaction(async (tx) => {
        await lockEvent(tx, ctx.organizationId, event);
        const row = await lockSession(tx, ctx.organizationId, event, id, actor);
        if (!row.closed_at) {
          await tx.execute(sql`select i.id from invoice i where i.organization_id = ${ctx.organizationId}
            and i.id in (select p.invoice_id from cash_session_payment cp join invoice_payment p
              on p.organization_id=cp.organization_id and p.id=cp.payment_id
              where cp.organization_id=${ctx.organizationId} and cp.session_id=${id})
            order by i.id for update`);
        }
        const report = (
          await sessions(tx, ctx.organizationId, event, actor)
        ).find((s) => s.id === id)!;
        if (row.closed_at) {
          if (report.countedCashCents !== counted) fail('closed');
          return report;
        }
        await tx.execute(sql`update cash_session set closed_at = clock_timestamp(), cash_cents = ${report.cashCents},
          card_cents = ${report.cardCents}, counted_cash_cents = ${counted}, difference_cents = ${counted - report.cashCents}
          where organization_id = ${ctx.organizationId} and id = ${id}`);
        await tx.execute(sql`insert into event_payment_audit (organization_id,event_id,action,actor,details)
          values (${ctx.organizationId},${event},'cash_session_closed',${actor},${JSON.stringify({ sessionId: id, cashCents: report.cashCents, cardCents: report.cardCents, countedCashCents: counted, differenceCents: counted - report.cashCents })}::jsonb)`);
        return (await sessions(tx, ctx.organizationId, event, actor)).find(
          (s) => s.id === id,
        )!;
      });
    },
  };
}
