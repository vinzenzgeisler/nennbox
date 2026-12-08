import {
  pgTable,
  uuid,
  text,
  timestamp,
  unique,
  uniqueIndex,
  check,
  integer,
  foreignKey,
  boolean,
  jsonb,
  primaryKey,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organizations, eventClasses, events } from './organization.js';
import { registrationGroups } from './entries.js';

export const eventClassPricingRules = pgTable(
  'event_class_pricing_rule',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    classId: uuid('class_id').notNull(),
    baseCents: integer('base_cents').notNull(),
    additionalEntryAdjustmentCents: integer('additional_entry_adjustment_cents')
      .notNull()
      .default(0),
    earlyBirdDeadline: timestamp('early_bird_deadline', { withTimezone: true }),
    earlyBirdDiscountCents: integer('early_bird_discount_cents')
      .notNull()
      .default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique('event_class_price_org_event_class_unique').on(
      t.organizationId,
      t.eventId,
      t.classId,
    ),
    foreignKey({
      columns: [t.organizationId, t.eventId, t.classId],
      foreignColumns: [
        eventClasses.organizationId,
        eventClasses.eventId,
        eventClasses.id,
      ],
      name: 'event_class_price_class_fk',
    }).onDelete('cascade'),
    check(
      'event_class_price_nonnegative_check',
      sql`${t.baseCents} >= 0 and ${t.earlyBirdDiscountCents} >= 0`,
    ),
  ],
);
export const organizationPaymentRecipients = pgTable(
  'organization_payment_recipient',
  {
    organizationId: uuid('organization_id')
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    accountName: text('account_name').notNull(),
    address: text('address'),
    iban: text('iban').notNull(),
    bic: text('bic'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);
export const invoiceReferenceCounters = pgTable('invoice_reference_counter', {
  organizationId: uuid('organization_id')
    .primaryKey()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  nextValue: integer('next_value').notNull(),
});
export const invoices = pgTable(
  'invoice',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    registrationGroupId: uuid('registration_group_id').notNull(),
    totalCents: integer('total_cents').notNull(),
    currency: text('currency').notNull(),
    paymentReference: text('payment_reference').notNull(),
    status: text('status').notNull().default('open'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledReason: text('cancelled_reason'),
    cancelledBy: text('cancelled_by'),
    /** Maintained by database triggers from the event's due-date rule. */
    dueAt: timestamp('due_at', { withTimezone: true }),
    admittedAt: timestamp('admitted_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique('invoice_org_group_unique').on(
      t.organizationId,
      t.registrationGroupId,
    ),
    unique('invoice_org_reference_unique').on(
      t.organizationId,
      t.paymentReference,
    ),
    foreignKey({
      columns: [t.organizationId, t.eventId, t.registrationGroupId],
      foreignColumns: [
        registrationGroups.organizationId,
        registrationGroups.eventId,
        registrationGroups.id,
      ],
      name: 'invoice_org_group_fk',
    }).onDelete('cascade'),
    check('invoice_amount_check', sql`${t.totalCents} >= 0`),
    check(
      'invoice_status_check',
      sql`${t.status} in ('open','partially_paid','paid','cancelled')`,
    ),
  ],
);
export const invoicePayments = pgTable(
  'invoice_payment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    invoiceId: uuid('invoice_id').notNull(),
    amountCents: integer('amount_cents').notNull(),
    reversesPaymentId: uuid('reverses_payment_id'),
    providerPaymentId: text('provider_payment_id'),
    providerRefundId: text('provider_refund_id'),
    method: text('method').notNull().default('manual'),
    actor: text('actor').notNull(),
    reason: text('reason').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.invoiceId],
      foreignColumns: [invoices.organizationId, invoices.id],
      name: 'invoice_payment_invoice_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.organizationId, t.reversesPaymentId],
      foreignColumns: [t.organizationId, t.id],
      name: 'invoice_payment_reversal_fk',
    }),
    uniqueIndex('invoice_payment_org_provider_unique')
      .on(t.organizationId, t.providerPaymentId)
      .where(
        sql`${t.providerPaymentId} is not null and ${t.providerRefundId} is null`,
      ),
    unique('invoice_payment_org_refund_unique').on(
      t.organizationId,
      t.providerRefundId,
    ),
    check(
      'invoice_payment_method_check',
      sql`${t.method} in ('manual','online','transfer','cash','card')`,
    ),
    check('invoice_payment_amount_nonzero_check', sql`${t.amountCents} <> 0`),
    check('invoice_payment_actor_check', sql`length(trim(${t.actor})) > 0`),
    check('invoice_payment_reason_check', sql`length(trim(${t.reason})) > 0`),
  ],
);
export const invoicePaymentAuditEvents = pgTable(
  'invoice_payment_audit_event',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    paymentId: uuid('payment_id').notNull(),
    action: text('action').notNull(),
    actor: text('actor').notNull(),
    reason: text('reason').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.paymentId],
      foreignColumns: [invoicePayments.organizationId, invoicePayments.id],
      name: 'invoice_payment_audit_payment_fk',
    }).onDelete('cascade'),
  ],
);

/** Due-date and reminder rule of one event; no row means the defaults of the migration. */
export const eventPaymentSettings = pgTable(
  'event_payment_settings',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    invoiceBasis: text('invoice_basis').notNull().default('admission'),
    dueDays: integer('due_days').notNull().default(14),
    dueCap: text('due_cap').notNull().default('registration_close'),
    remindersAutomatic: boolean('reminders_automatic').notNull().default(false),
    reminderLevels: integer('reminder_levels').notNull().default(2),
    reminderFirstDays: integer('reminder_first_days').notNull().default(5),
    reminderSecondDays: integer('reminder_second_days').notNull().default(10),
    updatedBy: text('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.eventId] }),
    foreignKey({
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
      name: 'event_payment_settings_event_fk',
    }).onDelete('cascade'),
  ],
);
/** Who reminded which invoice when, at which level, by hand or by the worker. */
export const invoiceReminders = pgTable(
  'invoice_reminder',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    invoiceId: uuid('invoice_id').notNull(),
    level: integer('level').notNull(),
    mode: text('mode').notNull(),
    actor: text('actor').notNull(),
    outboxId: uuid('outbox_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.invoiceId],
      foreignColumns: [invoices.organizationId, invoices.id],
      name: 'invoice_reminder_invoice_fk',
    }).onDelete('cascade'),
  ],
);
export const eventPaymentAudit = pgTable('event_payment_audit', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  eventId: uuid('event_id'),
  action: text('action').notNull(),
  actor: text('actor').notNull(),
  details: jsonb('details')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
