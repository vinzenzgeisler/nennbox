import {
  boolean,
  pgTable,
  uuid,
  text,
  timestamp,
  foreignKey,
  check,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { registrationGroups } from './entries.js';

const accessColumns = () => ({
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull(),
  eventId: uuid('event_id').notNull(),
  registrationGroupId: uuid('registration_group_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const driverPortalLinks = pgTable(
  'driver_portal_link',
  {
    ...accessColumns(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.eventId, t.registrationGroupId],
      foreignColumns: [
        registrationGroups.organizationId,
        registrationGroups.eventId,
        registrationGroups.id,
      ],
    }).onDelete('cascade'),
  ],
);
export const driverPortalSessions = pgTable(
  'driver_portal_session',
  {
    ...accessColumns(),
    healthErasureOnly: boolean('health_erasure_only').notNull().default(false),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.eventId, t.registrationGroupId],
      foreignColumns: [
        registrationGroups.organizationId,
        registrationGroups.eventId,
        registrationGroups.id,
      ],
    }).onDelete('cascade'),
  ],
);
/** Security trail for portal sessions; holds no personal data. */
export const driverPortalAuditEvents = pgTable(
  'driver_portal_audit_event',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    registrationGroupId: uuid('registration_group_id').notNull(),
    sessionId: uuid('session_id').notNull(),
    action: text('action').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.eventId, t.registrationGroupId],
      foreignColumns: [
        registrationGroups.organizationId,
        registrationGroups.eventId,
        registrationGroups.id,
      ],
      name: 'driver_portal_audit_group_fk',
    }).onDelete('cascade'),
    check('driver_portal_audit_action_check', sql`${t.action} in ('logout')`),
    index('driver_portal_audit_group_idx').on(
      t.organizationId,
      t.registrationGroupId,
      t.occurredAt,
    ),
  ],
);
