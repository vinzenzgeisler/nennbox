import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { StaffEmailBudgetLane } from '@nennbox/core';

/** Source definitions only; coordinate generated migrations before activation. */
export const staffEmailChallenges = pgTable(
  'staff_email_challenge',
  {
    email: text('email').primaryKey(),
    id: text('id').notNull().unique(),
    codeHash: text('code_hash').notNull(),
    locale: text('locale').$type<'de' | 'en'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    sessionTokenHash: text('session_token_hash'),
  },
  (t) => [
    index('staff_email_challenge_expiry_idx').on(t.expiresAt),
    check(
      'staff_email_challenge_email_check',
      sql`${t.email} = lower(btrim(${t.email})) and length(${t.email}) > 0`,
    ),
    check(
      'staff_email_challenge_id_check',
      sql`${t.id} ~ '^[A-Za-z0-9_-]{43}$'`,
    ),
    check(
      'staff_email_challenge_hash_check',
      sql`${t.codeHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'staff_email_challenge_locale_check',
      sql`${t.locale} in ('de','en')`,
    ),
    check(
      'staff_email_challenge_attempts_check',
      sql`${t.attempts} between 0 and 5`,
    ),
    check(
      'staff_email_challenge_time_check',
      sql`isfinite(${t.createdAt}) and isfinite(${t.expiresAt}) and ${t.expiresAt} = ${t.createdAt} + interval '10 minutes'
    and (${t.consumedAt} is null or (isfinite(${t.consumedAt}) and ${t.consumedAt} >= ${t.createdAt} and ${t.consumedAt} < ${t.expiresAt} and ${t.attempts} > 0))
    and (${t.nextAttemptAt} is null or (isfinite(${t.nextAttemptAt}) and ${t.nextAttemptAt} >= ${t.createdAt} and ${t.attempts} > 0))
    and (${t.consumedAt} is null or ${t.nextAttemptAt} is null)`,
    ),
  ],
);

/** IP keys are keyed pseudonyms; email keys are SHA-256, never raw addresses. */
export const staffEmailBudgets = pgTable(
  'staff_email_budget',
  {
    lane: text('lane').$type<StaffEmailBudgetLane>().notNull(),
    key: text('key').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    count: integer('count').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.lane, t.key] }),
    index('staff_email_budget_started_idx').on(t.startedAt),
    check(
      'staff_email_budget_lane_check',
      sql`${t.lane} in ('request-ip','request-email','verify-ip','verify-email')`,
    ),
    check('staff_email_budget_key_check', sql`${t.key} ~ '^[0-9a-f]{64}$'`),
    check(
      'staff_email_budget_count_check',
      sql`${t.count} >= 0 and ${t.count} <= case ${t.lane} when 'request-ip' then 31 when 'request-email' then 6 when 'verify-ip' then 101 else 21 end`,
    ),
    check('staff_email_budget_time_check', sql`isfinite(${t.startedAt})`),
  ],
);

/** Deployment-global sealed intent; intentionally not the tenant email_outbox. */
export const staffEmailOutbox = pgTable(
  'staff_email_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recipient: text('recipient').notNull(),
    challengeId: text('challenge_id').notNull(),
    locale: text('locale').$type<'de' | 'en'>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    sealedCode: text('sealed_code').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    availableAt: timestamp('available_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index('staff_email_outbox_expiry_idx').on(t.expiresAt),
    check(
      'staff_email_outbox_attempts_check',
      sql`${t.attempts} between 0 and 5`,
    ),
    check(
      'staff_email_outbox_available_check',
      sql`isfinite(${t.availableAt})`,
    ),
    check('staff_email_outbox_locale_check', sql`${t.locale} in ('de','en')`),
    check(
      'staff_email_outbox_id_check',
      sql`${t.challengeId} ~ '^[A-Za-z0-9_-]{43}$' and ${t.idempotencyKey} = 'staff-email-code:' || ${t.challengeId}`,
    ),
    check(
      'staff_email_outbox_envelope_check',
      sql`${t.sealedCode} ~ '^v1\\.[A-Za-z0-9_-]{16}\\.[A-Za-z0-9_-]{8}\\.[A-Za-z0-9_-]{22}$'`,
    ),
    check('staff_email_outbox_time_check', sql`isfinite(${t.expiresAt})`),
  ],
);

/** UUID correlations only; no email, IP, challenge, proof or delivery payload. */
export const staffEmailAudit = pgTable(
  'staff_email_audit',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    action: text('action')
      .$type<
        | 'request'
        | 'step-up-proven'
        | 'password-authenticated'
        | 'password-rejected'
        | 'password-changed'
        | 'password-reset'
        | 'redeem'
        | 'session-issued'
        | 'session-revoked'
        | 'setup-claimed'
        | 'passkey-registered'
        | 'passkey-renamed'
        | 'passkey-removed'
        | 'passkey-authenticated'
        | 'passkey-rejected'
      >()
      .notNull(),
    outcome: text('outcome')
      .$type<'accepted' | 'rejected' | 'limited'>()
      .notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    accountId: uuid('account_id'),
    sessionId: uuid('session_id'),
    organizationId: uuid('organization_id'),
  },
  (t) => [
    index('staff_email_audit_time_idx').on(t.occurredAt),
    check(
      'staff_email_audit_action_check',
      sql`${t.action} in ('request','redeem','session-issued','session-revoked','setup-claimed','passkey-registered','passkey-renamed','passkey-removed','passkey-authenticated','passkey-rejected','step-up-proven','password-authenticated','password-rejected','password-changed','password-reset')`,
    ),
    check(
      'staff_email_audit_outcome_check',
      sql`${t.outcome} in ('accepted','rejected','limited')`,
    ),
    check('staff_email_audit_time_check', sql`isfinite(${t.occurredAt})`),
  ],
);
