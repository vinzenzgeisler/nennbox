import { sql } from 'drizzle-orm';
import type { EventAccessResource, RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import { uuidPattern } from './database.js';

/** Fixed SQL identifiers only. Caller input is always a bound value. */
export async function resolveAccessEvent(
  db: Database,
  ctx: RequestContext,
  resource: EventAccessResource,
) {
  const { kind, id } = resource;
  if (kind !== 'slug' && !uuidPattern.test(id)) return null;
  const org = ctx.organizationId;
  const queries = {
    event: sql`select id as event_id from event where organization_id = ${org} and id = ${id}`,
    slug: sql`select id as event_id from event where organization_id = ${org} and slug = ${id}`,
    entry: sql`select event_id from entry where organization_id = ${org} and id = ${id}`,
    class: sql`select event_id from event_class where organization_id = ${org} and id = ${id}`,
    invoice: sql`select event_id from invoice where organization_id = ${org} and id = ${id}`,
    payment: sql`select i.event_id from invoice_payment p join invoice i on i.organization_id=p.organization_id and i.id=p.invoice_id where p.organization_id=${org} and p.id=${id}`,
    change: sql`select event_id from entry_change_request where organization_id = ${org} and id = ${id}`,
    campaign: sql`select event_id from message_campaign where organization_id = ${org} and id = ${id}`,
    ticket: sql`select event_id from ticket where organization_id = ${org} and id = ${id}`,
    artifact: sql`select event_id from artifact_job where organization_id = ${org} and id = ${id}`,
    refundIntent: sql`select e.event_id from payment_refund_intent r join entry e on e.organization_id=r.organization_id and e.id=r.entry_id where r.organization_id=${org} and r.id=${id}`,
    group: sql`select event_id from registration_group where organization_id = ${org} and id = ${id}`,
    template: sql`select event_id from message_template where organization_id = ${org} and id = ${id}`,
    document: sql`select event_id from entry_document where organization_id = ${org} and id = ${id}`,
    upload: sql`select event_id from registration_form_upload where organization_id = ${org} and object_id = ${id}`,
  };
  const query = queries[kind];
  if (!query) return null;
  const result = await db.execute<{ event_id: string | null }>(query);
  return result.rows[0]?.event_id ?? null;
}
