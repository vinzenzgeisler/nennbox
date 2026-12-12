import { enableArchiveSystemOp } from './archive-system-op.js';
import { prepareEventMemoryErasure } from './participant-memory-event-erasure.js';
import { sql } from 'drizzle-orm';
import {
  assertParticipantRetentionMonths,
  planEventRetention,
  ProviderError,
  type EventRetentionPreview,
  type RequestContext,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import { eraseGroupHealthData } from './erase-group-health.js';
import { eraseEventParticipants } from './event-retention-erase.js';

type Scope = Pick<RequestContext, 'organizationId'>;

async function preview(
  db: Database | TransactionDatabase,
  ctx: Scope,
  eventId: string,
): Promise<EventRetentionPreview | null> {
  const result = await db.execute<{
    ends_on: string;
    participant_retention_months: number;
    erased_at: Date | null;
    health_erased_at: Date | null;
    entries: string;
    groups: string;
    documents: string;
    health_groups: string;
  }>(sql`select e.ends_on::text,o.participant_retention_months,s.erased_at,s.health_erased_at,
    (select count(*) from entry where organization_id = e.organization_id and event_id = e.id) entries,
    (select count(*) from registration_group where organization_id = e.organization_id and event_id = e.id) groups,
    (select count(*) from entry_document where organization_id = e.organization_id and event_id = e.id) documents,
    (select count(*) from registration_group where organization_id = e.organization_id and event_id = e.id
      and (blood_group is not null or emergency_contact_name is not null or emergency_contact_phone is not null)) health_groups
    from event e join organization o on o.id = e.organization_id
    left join event_retention_state s on s.organization_id = e.organization_id and s.event_id = e.id
    where e.organization_id = ${ctx.organizationId} and e.id = ${eventId}`);
  const row = result.rows[0];
  return row
    ? {
        ...planEventRetention(row.ends_on, row.participant_retention_months),
        erasedAt: row.erased_at ? new Date(row.erased_at).toISOString() : null,
        healthErasedAt: row.health_erased_at
          ? new Date(row.health_erased_at).toISOString()
          : null,
        accountingRetentionYears: 10,
        correspondenceRetentionYears: 6,
        counts: {
          entries: Number(row.entries),
          groups: Number(row.groups),
          documents: Number(row.documents),
          healthGroups: Number(row.health_groups),
        },
      }
    : null;
}

export function createEventRetentionRepository(
  db: Database,
  options: { now?: () => Date } = {},
) {
  const now = options.now ?? (() => new Date());
  return {
    preview: (ctx: RequestContext, eventId: string) =>
      preview(db, ctx, eventId),
    async configure(ctx: RequestContext, months: number) {
      if (!ctx.permissions.has('organization:update'))
        throw new ProviderError('forbidden', 'forbidden');
      assertParticipantRetentionMonths(months);
      await db.execute(sql`update organization set participant_retention_months = ${months}, updated_at = now()
        where id = ${ctx.organizationId}`);
    },
    /** Transactional tenant/event claim; crash rolls back the complete phase. */
    async erase(ctx: Scope, eventId: string) {
      return db.transaction(async (tx) => {
        await enableArchiveSystemOp(tx);
        const claim =
          await tx.execute(sql`select id from event where organization_id = ${ctx.organizationId}
          and id = ${eventId}
          and pg_try_advisory_xact_lock(hashtextextended(organization_id::text || ':retention', 0))
          for no key update skip locked`);
        if (!claim.rowCount) return null;
        const plan = await preview(tx, ctx, eventId);
        if (!plan) return null;
        const org = ctx.organizationId;
        const day = await tx.execute<{
          day: string;
        }>(sql`select to_char(${now()}::timestamptz at time zone timezone,'YYYY-MM-DD') as day
          from organization where id = ${org}`);
        const today = day.rows[0]!.day;
        await tx.execute(sql`insert into event_retention_state(organization_id,event_id)
          values (${org},${eventId}) on conflict do nothing`);
        const reconcileMemory =
          (!plan.healthErasedAt && today >= plan.healthDeleteOn) ||
          (!plan.erasedAt && today >= plan.participantDeleteOn)
            ? await prepareEventMemoryErasure(tx, org, eventId)
            : null;
        if (!plan.healthErasedAt && today >= plan.healthDeleteOn) {
          await tx.execute(sql`insert into event_lifecycle_audit(organization_id,event_id,action,actor,details)
            values (${org},${eventId},'health_erased','system-retention',${JSON.stringify({ healthGroups: plan.counts.healthGroups })}::jsonb)`);
          const groups = await tx.execute<{
            id: string;
          }>(sql`select id from registration_group
            where organization_id = ${org} and event_id = ${eventId} order by id`);
          for (const group of groups.rows)
            await eraseGroupHealthData(tx, org, group.id, 'retention', {
              memoryPrepared: true,
            });
          await tx.execute(sql`update entry_passenger set emergency_contact_name = null, emergency_contact_phone = null
            where organization_id = ${org} and event_id = ${eventId}`);
          // Draft blobs may contain arbitrary custom health fields; expire the whole draft.
          await tx.execute(
            sql`delete from registration_form_draft where organization_id = ${org} and event_id = ${eventId}`,
          );
          await tx.execute(sql`update event_retention_state set health_erased_at = ${now()}
            where organization_id = ${org} and event_id = ${eventId}`);
        }
        if (!plan.erasedAt && today >= plan.participantDeleteOn) {
          await tx.execute(sql`insert into event_lifecycle_audit(organization_id,event_id,action,actor,details)
            values (${org},${eventId},'participants_erased','system-retention',${JSON.stringify({ ...plan.counts, accountingRetained: true })}::jsonb)`);
          await eraseEventParticipants(tx, org, eventId);
          await tx.execute(sql`update event_retention_state set erased_at = ${now()}
            where organization_id = ${org} and event_id = ${eventId}`);
        }
        await reconcileMemory?.();
        return plan;
      });
    },
    /** Discovery is bounded; completed events are excluded so later events cannot starve. */
    async dueEvents(ctx: Scope, limit = 50): Promise<string[]> {
      const result = await db.execute<{
        id: string;
      }>(sql`select e.id from event e
        join organization o on o.id = e.organization_id
        left join event_retention_state s on s.organization_id = e.organization_id and s.event_id = e.id
        where e.organization_id = ${ctx.organizationId}
        and ((s.health_erased_at is null and e.ends_on + 14 <= (${now()}::timestamptz at time zone o.timezone)::date)
          or (s.erased_at is null and (e.ends_on + make_interval(months => o.participant_retention_months))::date <= (${now()}::timestamptz at time zone o.timezone)::date))
        order by e.ends_on,e.id limit ${limit}`);
      return result.rows.map((row) => row.id);
    },
    /** Expired credentials are independent of event retention phases.
     * Each bounded batch commits separately; busy rows are left for a later run.
     */
    async cleanupParticipantAccess(ctx: Scope) {
      const org = ctx.organizationId;
      const cutoff = now();
      const batchSize = 250;
      for (const table of [
        'participant_email_change',
        'participant_step_up_code',
        'driver_portal_session',
        'participant_mail_token',
      ]) {
        let deleted: number;
        do {
          deleted = await db.transaction(async (tx) => {
            await enableArchiveSystemOp(tx);
            // Session cascades touch pending changes and codes. Claim parents in
            // the same event → group → session order as confirmation, before any
            // child locks; otherwise its group-wide revocation could deadlock.
            // MATERIALIZED fixes the lock order even if PostgreSQL inlines CTEs.
            const candidates =
              table === 'driver_portal_session'
                ? sql`with hints as materialized (
                    select id, event_id, registration_group_id from driver_portal_session
                    where organization_id = ${org} and expires_at <= ${cutoff}
                    order by expires_at, id limit ${batchSize}
                  ), locked_events as materialized (
                    select e.id from event e
                    where e.organization_id = ${org} and e.id in (select event_id from hints)
                    order by e.id for share skip locked
                  ), locked_groups as materialized (
                    select g.id from registration_group g
                    where g.organization_id = ${org}
                      and g.event_id in (select id from locked_events)
                      and g.id in (select registration_group_id from hints)
                    order by g.id for update skip locked
                  ), candidates as materialized (
                    select s.id from driver_portal_session s
                    where s.organization_id = ${org} and s.expires_at <= ${cutoff}
                      and s.id in (select id from hints)
                      and s.registration_group_id in (select id from locked_groups)
                    order by s.expires_at, s.id for update skip locked
                  )`
                : sql`with candidates as materialized (
                    select id from ${sql.identifier(table)}
                    where organization_id = ${org} and expires_at <= ${cutoff}
                    order by expires_at, id limit ${batchSize} for update skip locked
                  )`;
            const result = await tx.execute(sql`${candidates}
              delete from ${sql.identifier(table)} where organization_id = ${org}
                and id in (select id from candidates)`);
            return result.rowCount ?? 0;
          });
          // A short batch may have skipped locked rows; drain all available work.
        } while (deleted > 0);
      }
    },
    async claimObjects(ctx: Scope, limit = 100, leaseMs = 300_000) {
      const rows = await db.execute<{
        objectId: string;
        claimToken: string;
      }>(sql`
        with candidates as (
          select object_id from event_retention_object q where q.organization_id = ${ctx.organizationId}
            and (claimed_until is null or claimed_until < now())
            and not exists(select 1 from entry_document d where d.organization_id = q.organization_id and d.object_id = q.object_id)
            and not exists(select 1 from artifact_job a where a.organization_id = q.organization_id and a.object_id = q.object_id)
            and not exists(select 1 from registration_form_upload u where u.organization_id = q.organization_id and u.object_id = q.object_id)
            and not exists(select 1 from participant_memory_document m where m.organization_id = q.organization_id and m.object_id = q.object_id)
          order by created_at,object_id limit ${limit} for update skip locked)
        update event_retention_object q set claimed_until = now() + ${leaseMs} * interval '1 millisecond', claim_token = gen_random_uuid()
        from candidates c where q.organization_id = ${ctx.organizationId} and q.object_id = c.object_id
        returning q.object_id as "objectId",q.claim_token as "claimToken"`);
      return rows.rows;
    },
    async completeObject(ctx: Scope, objectId: string, claimToken: string) {
      await db.execute(sql`delete from event_retention_object where organization_id = ${ctx.organizationId}
        and object_id = ${objectId} and claim_token = ${claimToken}`);
    },
    async releaseObject(ctx: Scope, objectId: string, claimToken: string) {
      await db.execute(sql`update event_retention_object set claimed_until = null,claim_token = null
        where organization_id = ${ctx.organizationId} and object_id = ${objectId} and claim_token = ${claimToken}`);
    },
  };
}
