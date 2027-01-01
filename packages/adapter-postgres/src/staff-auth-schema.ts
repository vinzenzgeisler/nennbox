import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/** Deployment-global: deliberately independent of organizations and OIDC identities. */
export const staffAccounts = pgTable(
  'staff_account',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    locale: text('locale').notNull(),
    status: text('status')
      .$type<'active' | 'disabled'>()
      .notNull()
      .default('active'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      'staff_account_status_check',
      sql`${t.status} in ('active', 'disabled')`,
    ),
    check(
      'staff_account_email_check',
      sql`${t.email} = lower(btrim(${t.email})) and length(${t.email}) > 0`,
    ),
  ],
);

/** Hash-only sessions; ownership and creation time are immutable in the adapter. */
export const staffSessions = pgTable(
  'staff_session',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => staffAccounts.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    provenAt: timestamp('proven_at', { withTimezone: true }),
    // Authentication time, not cookie issuance. Rotations inherit the old proof.
    authenticatedAt: timestamp('authenticated_at', { withTimezone: true }),
    rememberMe: boolean('remember_me').notNull().default(true),
  },
  (t) => [
    index('staff_session_account_idx').on(t.accountId),
    check('staff_session_hash_check', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'staff_session_user_agent_check',
      sql`${t.userAgent} is null or length(${t.userAgent}) between 1 and 300`,
    ),
    check(
      'staff_session_authenticated_check',
      sql`${t.authenticatedAt} is null or (isfinite(${t.authenticatedAt}) and ${t.authenticatedAt} <= ${t.createdAt})`,
    ),
    check(
      'staff_session_proven_check',
      sql`${t.provenAt} is null or (isfinite(${t.provenAt}) and ${t.provenAt} >= ${t.createdAt})`,
    ),
    check(
      'staff_session_time_check',
      sql`isfinite(${t.createdAt}) and isfinite(${t.lastSeenAt}) and ${t.createdAt} <= ${t.lastSeenAt}`,
    ),
  ],
);
