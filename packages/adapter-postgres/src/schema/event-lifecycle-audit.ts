import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';
import { organizations } from './organization.js';

/** Deliberately no event FK: hard deletion must not erase its evidence. */
export const eventLifecycleAudit = pgTable(
  'event_lifecycle_audit',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id').notNull(),
    action: text('action').notNull(),
    actor: text('actor').notNull(),
    details: jsonb('details')
      .$type<Record<string, string | number | boolean>>()
      .notNull()
      .default({}),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('event_lifecycle_audit_scope_idx').on(
      t.organizationId,
      t.eventId,
      t.occurredAt,
    ),
  ],
);
