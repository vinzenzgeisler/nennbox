import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  foreignKey,
  index,
} from 'drizzle-orm/pg-core';
import { registrationGroups } from './entries.js';
import { driverPortalSessions } from './driver-portal.js';

/**
 * Personal participant access (#291). Every participant mail carries a personal
 * link whose token lives in the URL fragment and is exchanged per POST for an
 * registration-group-bound device session. Tokens are stored hashed only and stay redeemable
 * while they are valid, so mail scanners following links with GET consume
 * nothing and a mailed link keeps working for its whole lifetime.
 */
export const participantMailTokens = pgTable(
  'participant_mail_token',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    registrationGroupId: uuid('registration_group_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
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
    index('participant_mail_token_org_expiry_idx').on(
      t.organizationId,
      t.expiresAt,
    ),
    index('participant_mail_token_group_idx').on(
      t.organizationId,
      t.registrationGroupId,
    ),
  ],
);

/**
 * Step-up confirmation codes for sensitive participant actions (health data,
 * full data view). Hashed at rest, ten minutes lifetime, five attempts; one
 * active code per session.
 */
export const participantStepUpCodes = pgTable(
  'participant_step_up_code',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    sessionId: uuid('session_id').notNull(),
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
      columns: [t.organizationId, t.sessionId],
      foreignColumns: [
        driverPortalSessions.organizationId,
        driverPortalSessions.id,
      ],
    }).onDelete('cascade'),
    index('participant_step_up_code_org_expiry_idx').on(
      t.organizationId,
      t.expiresAt,
    ),
    index('participant_step_up_code_session_idx').on(
      t.organizationId,
      t.sessionId,
    ),
  ],
);
