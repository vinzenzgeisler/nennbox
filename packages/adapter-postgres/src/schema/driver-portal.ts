import {
  boolean,
  integer,
  pgTable,
  uuid,
  text,
  timestamp,
  foreignKey,
  check,
  index,
  uniqueIndex,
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
    /**
     * magic-link: short-lived session from the classic link request (fixed
     * expiry). mail-link: 30-day sliding session redeemed from a personal
     * mail link (#291).
     */
    source: text('source').notNull().default('magic-link'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Mail/link confirmation lasts 15 minutes; a security-answer confirmation lasts 24 hours. */
    stepUpExpiresAt: timestamp('step_up_expires_at', { withTimezone: true }),
    /**
     * Wrong answers to the security question (postal code or birth date) in
     * this session, counted atomically; at five only the mailed code is left.
     */
    challengeAttempts: integer('challenge_attempts').notNull().default(0),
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
    check(
      'driver_portal_session_source_check',
      sql`${t.source} in ('magic-link','mail-link')`,
    ),
    // Tenant-scoped unique target for the step-up code's session foreign key.
    uniqueIndex('driver_portal_session_org_id_unique').on(
      t.organizationId,
      t.id,
    ),
    index('driver_portal_session_org_expiry_idx').on(
      t.organizationId,
      t.expiresAt,
    ),
    index('driver_portal_session_group_idx').on(
      t.organizationId,
      t.registrationGroupId,
    ),
  ],
);
/** Security trail for group-scoped portal sessions. Office actions record their actor until retention. */
export const driverPortalAuditEvents = pgTable(
  'driver_portal_audit_event',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    registrationGroupId: uuid('registration_group_id').notNull(),
    sessionId: uuid('session_id'),
    action: text('action').notNull(),
    actor: text('actor'),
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
    check(
      'driver_portal_audit_actor_check',
      sql`${t.actor} is null or length(trim(${t.actor})) > 0`,
    ),
    check(
      'driver_portal_audit_action_check',
      sql`${t.action} in ('logout','logout-all','redeem','revoke','step-up-request','step-up-confirm','step-up-fail','challenge-confirm','challenge-fail','challenge-lock')`,
    ),
    index('driver_portal_audit_group_idx').on(
      t.organizationId,
      t.registrationGroupId,
      t.occurredAt,
    ),
  ],
);
