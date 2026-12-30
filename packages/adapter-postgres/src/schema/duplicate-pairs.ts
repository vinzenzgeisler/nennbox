import {
  pgTable,
  uuid,
  text,
  timestamp,
  primaryKey,
  foreignKey,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { entries } from './entries.js';
export const dismissedDuplicatePairs = pgTable(
  'dismissed_duplicate_pair',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    leftEntryId: uuid('left_entry_id').notNull(),
    rightEntryId: uuid('right_entry_id').notNull(),
    actor: text('actor').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({
      columns: [t.organizationId, t.eventId, t.leftEntryId, t.rightEntryId],
    }),
    check(
      'dismissed_duplicate_pair_order',
      sql`${t.leftEntryId} < ${t.rightEntryId}`,
    ),
    ...[t.leftEntryId, t.rightEntryId].map((id, index) =>
      foreignKey({
        columns: [t.organizationId, t.eventId, id],
        foreignColumns: [entries.organizationId, entries.eventId, entries.id],
        name: 'dismissed_duplicate_pair_entry_' + index + '_fk',
      }).onDelete('cascade'),
    ),
  ],
);
