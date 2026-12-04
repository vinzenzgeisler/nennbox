import {
  boolean,
  pgTable,
  uuid,
  text,
  timestamp,
  foreignKey,
} from 'drizzle-orm/pg-core';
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
