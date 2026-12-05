import {
  pgTable,
  uuid,
  text,
  timestamp,
  primaryKey,
  foreignKey,
} from 'drizzle-orm/pg-core';
import { invoices } from './billing.js';

/** Restricted accounting identity; never part of operational participant reads. */
export const retentionAccountingIdentity = pgTable(
  'retention_accounting_identity',
  {
    organizationId: uuid('organization_id').notNull(),
    invoiceId: uuid('invoice_id').notNull(),
    name: text('name').notNull(),
    street: text('street'),
    postalCode: text('postal_code'),
    city: text('city'),
    // Issuance snapshots must never be refreshed from mutable participant details.
    capturedAt: timestamp('captured_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    captureSource: text('capture_source').notNull().default('issuance'),
    retainUntil: timestamp('retain_until', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.invoiceId] }),
    foreignKey({
      columns: [t.organizationId, t.invoiceId],
      foreignColumns: [invoices.organizationId, invoices.id],
    }).onDelete('cascade'),
  ],
);
