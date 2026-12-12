import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  foreignKey,
  index,
} from 'drizzle-orm/pg-core';
import { registrationGroups } from './entries.js';
import { driverPortalSessions } from './driver-portal.js';

/** Pending address verification. Codes are keyed hashes; outbox carries only a nonce. */
export const participantEmailChanges = pgTable(
  'participant_email_change',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    registrationGroupId: uuid('registration_group_id').notNull(),
    sessionId: uuid('session_id').notNull(),
    email: text('email').notNull(),
    oldEmail: text('old_email').notNull(),
    locale: text('locale').notNull().default('de'),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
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
    foreignKey({
      columns: [t.organizationId, t.sessionId],
      foreignColumns: [
        driverPortalSessions.organizationId,
        driverPortalSessions.id,
      ],
    }).onDelete('cascade'),
    index('participant_email_change_org_expiry_idx').on(
      t.organizationId,
      t.expiresAt,
    ),
    index('participant_email_change_group_idx').on(
      t.organizationId,
      t.registrationGroupId,
      t.createdAt,
    ),
  ],
);
