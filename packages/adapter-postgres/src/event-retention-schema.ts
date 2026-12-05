import {
  pgTable,
  uuid,
  timestamp,
  primaryKey,
  foreignKey,
  jsonb,
  text,
} from 'drizzle-orm/pg-core';
import { events, organizations } from './schema/organization.js';

export const eventRetentionState = pgTable(
  'event_retention_state',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    healthErasedAt: timestamp('health_erased_at', { withTimezone: true }),
    erasedAt: timestamp('erased_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.eventId] }),
    foreignKey({
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
    }).onDelete('cascade'),
  ],
);

/** Transactional outbox: no storage reference is lost before physical deletion. */
export const eventRetentionObjects = pgTable(
  'event_retention_object',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    objectId: uuid('object_id').notNull(),
    claimToken: uuid('claim_token'),
    claimedUntil: timestamp('claimed_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.objectId] }),
    foreignKey({
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }),
  ],
);

/** Restricted legal exception, separated from operational participant views. */
export const eventRetentionCorrespondence = pgTable(
  'event_retention_correspondence',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    sourceId: uuid('source_id').notNull(),
    recipient: text('recipient').notNull(),
    templateKey: text('template_key').notNull(),
    variables: jsonb('variables').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull(),
    retainUntil: timestamp('retain_until', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.sourceId] }),
    foreignKey({
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }),
  ],
);
