import { and, eq, sql } from 'drizzle-orm';
import type { PaymentTimingSettings } from '@nennbox/contracts';
import type { RequestContext } from '@nennbox/core';
import type { Database } from '../database.js';
import { lockWritableEvent } from '../guards/event-write-guard.js';
import { eventPaymentAudit, eventPaymentSettings } from '../schema/billing.js';

type Row = typeof eventPaymentSettings.$inferSelect;

/** Same values as the column defaults of migration 0078 (and `defaultPaymentTimingSettings` in the contract). */
const defaultPaymentTimingSettings: PaymentTimingSettings = {
  invoiceBasis: 'admission',
  dueDays: 14,
  dueCap: 'registration_close',
  remindersAutomatic: false,
  reminderLevels: 2,
  reminderFirstDays: 5,
  reminderSecondDays: 10,
};

export function timingFromRow(row: Row | undefined): PaymentTimingSettings {
  if (!row) return { ...defaultPaymentTimingSettings };
  return {
    invoiceBasis: row.invoiceBasis as PaymentTimingSettings['invoiceBasis'],
    dueDays: row.dueDays,
    dueCap: row.dueCap as PaymentTimingSettings['dueCap'],
    remindersAutomatic: row.remindersAutomatic,
    reminderLevels: row.reminderLevels === 1 ? 1 : 2,
    reminderFirstDays: row.reminderFirstDays,
    reminderSecondDays: row.reminderSecondDays,
  };
}

export async function loadTimingSettings(
  db: Pick<Database, 'select'>,
  organizationId: string,
  eventId: string,
): Promise<PaymentTimingSettings> {
  const [row] = await db
    .select()
    .from(eventPaymentSettings)
    .where(
      and(
        eq(eventPaymentSettings.organizationId, organizationId),
        eq(eventPaymentSettings.eventId, eventId),
      ),
    )
    .limit(1);
  return timingFromRow(row);
}

/**
 * Stores the due-date and reminder rule of an event and moves the due date of invoices
 * that are unpaid and not yet reminded. Not allowed on archived events (the rule is frozen).
 */
export async function saveTimingSettings(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  settings: PaymentTimingSettings,
  actor: string,
): Promise<{
  settings: PaymentTimingSettings;
  updatedInvoices: number;
} | null> {
  return db.transaction(async (tx) => {
    if (!(await lockWritableEvent(tx, ctx.organizationId, eventId)))
      return null;
    const before = await loadTimingSettings(tx, ctx.organizationId, eventId);
    const values = {
      invoiceBasis: settings.invoiceBasis,
      dueDays: settings.dueDays,
      dueCap: settings.dueCap,
      remindersAutomatic: settings.remindersAutomatic,
      reminderLevels: settings.reminderLevels,
      reminderFirstDays: settings.reminderFirstDays,
      reminderSecondDays: settings.reminderSecondDays,
      updatedBy: actor,
      updatedAt: new Date(),
    };
    await tx
      .insert(eventPaymentSettings)
      .values({ organizationId: ctx.organizationId, eventId, ...values })
      .onConflictDoUpdate({
        target: [
          eventPaymentSettings.organizationId,
          eventPaymentSettings.eventId,
        ],
        set: values,
      });
    const result = await tx.execute(
      sql`select refresh_event_invoice_due(${ctx.organizationId}::uuid, ${eventId}::uuid) as changed`,
    );
    const updatedInvoices = Number(
      (result as unknown as { rows: { changed: number }[] }).rows[0]?.changed ??
        0,
    );
    await tx.insert(eventPaymentAudit).values({
      organizationId: ctx.organizationId,
      eventId,
      action: 'timing_settings_changed',
      actor,
      details: { before, after: settings, updatedInvoices },
    });
    return { settings, updatedInvoices };
  });
}
