import {
  pgTable,
  uuid,
  text,
  timestamp,
  check,
  index,
  foreignKey,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { entries } from './entries.js';

/**
 * A change a participant asked for on a field that needs the office's approval.
 * The old value stays valid until the office accepts; the decision is kept with
 * name, date and reason.
 */
export const entryChangeRequests = pgTable(
  'entry_change_request',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    entryId: uuid('entry_id').notNull(),
    fieldKey: text('field_key').notNull(),
    oldValue: jsonb('old_value'),
    newValue: jsonb('new_value'),
    status: text('status').notNull().default('pending'),
    requestedBy: text('requested_by').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.entryId],
      foreignColumns: [entries.organizationId, entries.id],
      name: 'entry_change_request_entry_fk',
    }).onDelete('cascade'),
    check(
      'entry_change_request_status_check',
      sql`${t.status} in ('pending','accepted','rejected','withdrawn')`,
    ),
    check(
      'entry_change_request_decision_check',
      sql`(${t.status} = 'pending') = (${t.decidedAt} is null) or ${t.status} = 'withdrawn'`,
    ),
    uniqueIndex('entry_change_request_open_unique')
      .on(t.organizationId, t.entryId, t.fieldKey)
      .where(sql`${t.status} = 'pending'`),
    index('entry_change_request_event_idx').on(
      t.organizationId,
      t.eventId,
      t.status,
      t.requestedAt,
    ),
  ],
);
