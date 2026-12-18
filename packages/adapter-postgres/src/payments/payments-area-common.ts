import { and, eq, sql } from 'drizzle-orm';
import type { ActiveMethods } from '@nennbox/contracts';
import type { Database } from '../database.js';
import { loadPaymentSettings } from './payment-settings.js';
import { organizationPaymentRecipients } from '../schema/billing.js';

export type Reader = Pick<Database, 'execute' | 'select'>;

export const rowsOf = <T>(result: unknown): T[] =>
  (result as { rows: T[] }).rows;

/** Ledger methods that are a bank transfer (older rows are named `manual`). */
export const TRANSFER_METHODS = ['manual', 'transfer'] as const;

/**
 * The payment methods an event offers: the club's choice for the event, the bank
 * account for transfers and, for online payment, whether this server has a provider.
 */
export async function loadActiveMethods(
  db: Reader,
  organizationId: string,
  eventId: string,
  providerConfigured: boolean,
): Promise<ActiveMethods> {
  const settings = await loadPaymentSettings(db, organizationId, eventId);
  const [recipient] = await db
    .select({ iban: organizationPaymentRecipients.iban })
    .from(organizationPaymentRecipients)
    .where(
      and(eq(organizationPaymentRecipients.organizationId, organizationId)),
    )
    .limit(1);
  return {
    transfer: Boolean(settings?.bankTransfer && recipient),
    online: Boolean(settings?.onlineEnabled && providerConfigured),
    onsite: Boolean(settings?.onSite),
  };
}

/** Whether an event exists in the tenant; guards every event-scoped read. */
export async function eventExists(
  db: Reader,
  organizationId: string,
  eventId: string,
): Promise<boolean> {
  const result = await db.execute(
    sql`select 1 from event where organization_id = ${organizationId} and id = ${eventId} limit 1`,
  );
  return rowsOf(result).length > 0;
}

/** Pseudonymous ledger actors (`issuer#subject`) shown as the member's name. */
export async function resolveActorNames(
  db: Reader,
  actors: readonly string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const people: { actor: string; issuer: string; subject: string }[] = [];
  for (const actor of new Set(actors)) {
    if (actor.startsWith('system:')) names.set(actor, 'System');
    else if (actor === 'retention') names.set(actor, 'Aufbewahrung');
    else {
      const at = actor.indexOf('#');
      if (at > 0)
        people.push({
          actor,
          issuer: actor.slice(0, at),
          subject: actor.slice(at + 1),
        });
      else names.set(actor, 'Unbekannt');
    }
  }
  if (people.length) {
    const found = rowsOf<{
      issuer: string;
      subject: string;
      name: string | null;
    }>(
      await db.execute(sql`
        select issuer, subject, coalesce(nullif(display_name, ''), email) as name from user_identity
        where (issuer, subject) in (${sql.join(
          people.map((p) => sql`(${p.issuer}, ${p.subject})`),
          sql`, `,
        )})`),
    );
    const byKey = new Map(
      found.map((f) => [`${f.issuer}#${f.subject}`, f.name]),
    );
    for (const p of people) names.set(p.actor, byKey.get(p.actor) ?? 'Team');
  }
  return names;
}

export const actorLabel = (names: Map<string, string>, actor: string) =>
  names.get(actor) ?? 'Unbekannt';

/** Display name of a person row under `alias`; erased persons are named as such. */
export const personNameSql = (alias: 'p' | 'pe' | 'd') =>
  sql`case when ${sql.raw(alias)}.deleted_at is not null then '[gelöscht]' else btrim(concat_ws(' ', ${sql.raw(alias)}.first_name, ${sql.raw(alias)}.last_name)) end`;
