import { pgTable, uuid, text, date, integer, timestamp, jsonb, unique, foreignKey, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organizations, events } from './organization.js';
import { entries, registrationGroups } from './entries.js';

export const paymentStatementImports = pgTable('payment_statement_import', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull(),
  eventId: uuid('event_id').notNull(),
  format: text('format').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique('payment_statement_import_org_id_unique').on(t.organizationId, t.id),
  foreignKey({ columns: [t.organizationId], foreignColumns: [organizations.id], name: 'payment_statement_import_org_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.organizationId, t.eventId], foreignColumns: [events.organizationId, events.id], name: 'payment_statement_import_event_fk' }).onDelete('cascade'),
  check('payment_statement_import_format_check', sql`${t.format} in ('camt053','csv')`),
]);

export const paymentStatementBookings = pgTable('payment_statement_booking', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull(),
  importId: uuid('import_id').notNull(),
  bookingHash: text('booking_hash').notNull(),
  bookingDate: date('booking_date').notNull(),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull(),
  confidence: text('confidence').notNull(),
  reason: text('reason').notNull(),
  entryId: uuid('entry_id'),
  registrationGroupId: uuid('registration_group_id'),
  paymentKind: text('payment_kind'),
  state: text('state').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique('payment_statement_booking_org_hash_unique').on(t.organizationId, t.bookingHash),
  foreignKey({ columns: [t.organizationId, t.importId], foreignColumns: [paymentStatementImports.organizationId, paymentStatementImports.id], name: 'payment_statement_booking_import_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.organizationId, t.entryId], foreignColumns: [entries.organizationId, entries.id], name: 'payment_statement_booking_entry_fk' }),
  foreignKey({ columns: [t.organizationId, t.registrationGroupId], foreignColumns: [registrationGroups.organizationId, registrationGroups.id], name: 'payment_statement_booking_group_fk' }),
  check('payment_statement_booking_confidence_check', sql`${t.confidence} in ('certain','suggested','unclear')`),
  check('payment_statement_booking_state_check', sql`${t.state} in ('pending','confirmed','ignored')`),
  check('payment_statement_booking_kind_check', sql`${t.paymentKind} is null or ${t.paymentKind} in ('exact','partial','overpayment','duplicate')`),
  index('payment_statement_booking_import_idx').on(t.organizationId, t.importId, t.createdAt),
]);

export const organizationPaymentCsvMappings = pgTable('organization_payment_csv_mapping', {
  organizationId: uuid('organization_id').primaryKey().references(() => organizations.id, { onDelete: 'cascade' }),
  mapping: jsonb('mapping').$type<import('@racepilot/core').CsvColumnMapping>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
