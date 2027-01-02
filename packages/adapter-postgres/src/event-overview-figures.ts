import { sql } from 'drizzle-orm';
import type { EventOverview, ParticipantLocale } from '@nennbox/contracts';
import {
  isWaiverMode,
  evaluateEventOpenReadiness,
  type EventConsentTerm,
} from '@nennbox/core';
import { entryHoldsPlace } from './entry-occupancy.js';
import { entryStatusCategory } from './entry-status-category.js';
import { entries } from './schema/entries.js';
import { missingRequiredDocuments } from './sql-helpers.js';
import { waiverReceivedPredicate } from './waiver-receipt.js';
import { rowsOf, type Reader } from './payments/payments-area-common.js';
import type { Database } from './database.js';
import { activeLegalTexts } from './legal-texts.js';
import { loadPaymentSettings } from './payments/payment-settings.js';

export const TREND_DAYS = 14;

/** Registrations per local day, oldest first, ending today. */
export async function loadRegistrationTrend(
  db: Reader,
  organizationId: string,
  eventId: string,
  today: string,
  timeZone: string,
): Promise<EventOverview['registrationTrend']> {
  const rows = rowsOf<{ day: string; count: number }>(
    await db.execute(sql`select to_char(d, 'YYYY-MM-DD') as day, count(e.id)::int as count
      from generate_series((${today}::date - ${TREND_DAYS - 1}::int)::timestamp, ${today}::timestamp, interval '1 day') d
      left join entry e on e.organization_id = ${organizationId} and e.event_id = ${eventId}
        and e.deleted_at is null and (e.created_at at time zone ${timeZone}::text)::date = d::date
      group by d order by d`),
  );
  return rows.map((row) => ({ date: row.day, count: row.count }));
}

/** Entries that hold a place, and how many of the accepted ones are ready for the start. */
export async function loadReadiness(
  db: Reader,
  organizationId: string,
  eventId: string,
): Promise<Pick<EventOverview, 'documents' | 'readiness'>> {
  const category = entryStatusCategory();
  const accepted = sql`${category} = 'accepted'`;
  const outstanding = sql`exists (select 1 from invoice i where i.organization_id = ${entries.organizationId}
    and i.registration_group_id = ${entries.registrationGroupId} and i.status in ('open', 'partially_paid'))`;
  const [row] = rowsOf<Record<string, number>>(
    await db.execute(sql`select
      (count(*) filter (where ${entryHoldsPlace(category)}))::int as holding,
      (count(*) filter (where ${entryHoldsPlace(category)} and not ${missingRequiredDocuments()}))::int as holding_documents,
      (count(*) filter (where ${accepted}))::int as accepted,
      (count(*) filter (where ${accepted} and not ${outstanding}))::int as paid,
      (count(*) filter (where ${accepted} and not ${missingRequiredDocuments()}))::int as documents,
      (count(*) filter (where ${accepted} and ${entries.assignedStartNumber} is not null))::int as numbered,
      (count(*) filter (where ${accepted} and ${waiverReceivedPredicate(true)}))::int as waiver
      from entry
      where organization_id = ${organizationId} and event_id = ${eventId} and deleted_at is null`),
  );
  const count = (key: string) => row?.[key] ?? 0;
  const [mode] = rowsOf<{ waiver_mode: string }>(
    await db.execute(sql`select waiver_mode from event
      where organization_id = ${organizationId} and id = ${eventId}`),
  );
  const waiverMode = isWaiverMode(mode?.waiver_mode)
    ? mode.waiver_mode
    : undefined;
  return {
    documents: {
      total: count('holding'),
      complete: count('holding_documents'),
    },
    readiness: {
      holdingPlace: count('holding'),
      accepted: count('accepted'),
      paid: count('paid'),
      documentsComplete: count('documents'),
      startNumbered: count('numbered'),
      waiverReceived: count('waiver'),
      ...(waiverMode ? { waiverMode } : {}),
    },
  };
}

/** Refund orders that still need work (planned, running, failed). */
export async function loadRefundsOpenCount(
  db: Reader,
  organizationId: string,
  eventId: string,
): Promise<number> {
  const [row] = rowsOf<{ count: number }>(
    await db.execute(sql`select count(*)::int as count
      from payment_refund_intent r
      join invoice i on i.organization_id = r.organization_id and i.id = r.invoice_id
      where r.organization_id = ${organizationId} and i.event_id = ${eventId}
        and r.status in ('pending', 'processing', 'failed')`),
  );
  return row?.count ?? 0;
}

/**
 * What the organizer still has to set up before opening. Only facts that are stored and
 * checkable count; nothing here proposes a setting or changes one.
 */
export async function loadSetupChecklist(
  db: Database,
  organizationId: string,
  eventId: string,
): Promise<NonNullable<EventOverview['setup']>> {
  const [basics] = rowsOf<{
    done: boolean;
    languages: ParticipantLocale[];
    consent_terms: EventConsentTerm[];
  }>(
    await db.execute(sql`select (nullif(btrim(coalesce(organizer_name, '')), '') is not null
        and registration_closes_at is not null) as done, languages, consent_terms
      from event where organization_id = ${organizationId} and id = ${eventId}`),
  );
  const [classes] = rowsOf<{ done: boolean }>(
    await db.execute(sql`select (count(*) > 0 and count(*) = count(p.class_id)) as done
      from event_class c
      left join event_class_pricing_rule p on p.organization_id = c.organization_id
        and p.event_id = c.event_id and p.class_id = c.id
      where c.organization_id = ${organizationId} and c.event_id = ${eventId}`),
  );
  const settings = await loadPaymentSettings(db, organizationId, eventId);
  const kinds = new Set(
    (await activeLegalTexts(db, organizationId)).map((row) => row.kind),
  );
  return [
    { key: 'basics', done: basics?.done ?? false },
    { key: 'classes', done: classes?.done ?? false },
    {
      key: 'payments',
      done: Boolean(
        settings &&
        (settings.bankTransfer || settings.onlineEnabled || settings.onSite),
      ),
    },
    {
      key: 'legal',
      done:
        kinds.has('privacy') &&
        kinds.has('terms') &&
        !evaluateEventOpenReadiness({
          classes: [],
          prices: [],
          terms: basics?.consent_terms ?? [],
          languages: basics?.languages,
        }).issues.includes('participation-terms-required'),
    },
  ];
}
