import { sql } from 'drizzle-orm';
import type { EntryStatusProjection } from '@nennbox/core';

// Keep outer columns explicitly qualified: Drizzle unqualifies interpolated columns in SELECT expressions.
/**
 * Only a fully cancelled group releases its shared invoice for a return.
 * Bank balances require an office return; provider balances can include the
 * organizer's retained share after a completed rule (including a 0% rule).
 * Unresolved intents and explicit provider reservations still need attention.
 */
export const refundPending = sql<
  'active' | 'pending' | 'settled'
>`case when not exists (select 1 from entry e
  where e.organization_id = invoice.organization_id
    and e.registration_group_id = invoice.registration_group_id and e.deleted_at is null
    and entry_status_category(e.organization_id, e.workflow_revision_id, e.acceptance_status)
      not in ('withdrawn', 'rejected'))
  then case when
    (select coalesce(sum(p.amount_cents), 0) from invoice_payment p
      where p.organization_id = invoice.organization_id and p.invoice_id = invoice.id
        and p.method = 'manual' and p.provider_payment_id is null) > 0
    or exists (select 1 from payment_refund_reservation r
      where r.organization_id = invoice.organization_id and r.invoice_id = invoice.id
        and r.status = 'reserved')
    or (
      (select coalesce(sum(p.amount_cents), 0) from invoice_payment p
        where p.organization_id = invoice.organization_id and p.invoice_id = invoice.id
          and p.provider_payment_id is not null) > 0
      and not coalesce((
        select i.failure is null and i.trigger <> 'late_payment'
          and (i.status = 'done' or (i.status = 'skipped' and i.percent = 0))
        from payment_refund_intent i
        where i.organization_id = invoice.organization_id and i.invoice_id = invoice.id
          and i.status <> 'superseded'
        order by i.created_at desc, i.updated_at desc, i.id desc limit 1
      ), false)
    )
    then 'pending' else 'settled' end else 'active' end`;

export function projectPendingRefund(
  projection: EntryStatusProjection,
  state: 'active' | 'pending' | 'settled',
): EntryStatusProjection {
  if (state === 'active') return projection;
  return {
    ...projection,
    dimensions: projection.dimensions.map((dimension) =>
      dimension.key === 'payment'
        ? {
            ...dimension,
            value: state === 'pending' ? 'refund_pending' : 'not_relevant',
            label:
              state === 'pending'
                ? { de: 'Rückzahlung offen', en: 'Refund pending' }
                : {
                    de: 'Keine offene Rückzahlung',
                    en: 'No outstanding refund',
                  },
            meaning:
              state === 'pending'
                ? ('missing' as const)
                : ('not_relevant' as const),
            nextAction: null,
          }
        : dimension,
    ),
  };
}
