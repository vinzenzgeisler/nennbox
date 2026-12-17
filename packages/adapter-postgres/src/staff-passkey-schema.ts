import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  bigint,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { staffAccounts } from './staff-auth-schema.js';

/** Deployment-wide WebAuthn credentials owned by a built-in staff account. */
export const staffPasskeys = pgTable(
  'staff_passkey',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => staffAccounts.id, { onDelete: 'cascade' }),
    credentialId: text('credential_id').notNull().unique(),
    publicKey: text('public_key').notNull(),
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    transports: jsonb('transports').$type<string[]>().notNull().default([]),
    name: text('name').notNull(),
    deviceType: text('device_type')
      .$type<'singleDevice' | 'multiDevice'>()
      .notNull(),
    backedUp: boolean('backed_up').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [
    index('staff_passkey_account_idx').on(t.accountId),
    check(
      'staff_passkey_credential_check',
      sql`${t.credentialId} ~ '^[A-Za-z0-9_-]+$' and length(${t.credentialId}) between 1 and 1024 and length(${t.publicKey}) > 0`,
    ),
    check(
      'staff_passkey_name_check',
      sql`length(btrim(${t.name})) between 1 and 100`,
    ),
    check(
      'staff_passkey_device_check',
      sql`${t.deviceType} in ('singleDevice','multiDevice')`,
    ),
    check('staff_passkey_counter_check', sql`${t.counter} >= 0`),
    check(
      'staff_passkey_time_check',
      sql`isfinite(${t.createdAt}) and (${t.lastUsedAt} is null or (isfinite(${t.lastUsedAt}) and ${t.lastUsedAt} >= ${t.createdAt}))`,
    ),
  ],
);

/** Single-use, five-minute server challenges; authentication challenges precede account discovery. */
export const staffPasskeyChallenges = pgTable(
  'staff_passkey_challenge',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    accountId: uuid('account_id').references(() => staffAccounts.id, {
      onDelete: 'cascade',
    }),
    purpose: text('purpose').$type<'register' | 'authenticate'>().notNull(),
    challenge: text('challenge').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (t) => [
    index('staff_passkey_challenge_expiry_idx').on(t.expiresAt),
    check(
      'staff_passkey_challenge_purpose_check',
      sql`${t.purpose} in ('register','authenticate') and (${t.purpose} = 'authenticate' or ${t.accountId} is not null)`,
    ),
    check(
      'staff_passkey_challenge_hash_check',
      sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'staff_passkey_challenge_value_check',
      sql`${t.challenge} ~ '^[A-Za-z0-9_-]{20,128}$'`,
    ),
    check(
      'staff_passkey_challenge_time_check',
      sql`isfinite(${t.createdAt}) and isfinite(${t.expiresAt}) and ${t.expiresAt} = ${t.createdAt} + interval '5 minutes'
    and (${t.consumedAt} is null or (isfinite(${t.consumedAt}) and ${t.consumedAt} >= ${t.createdAt} and ${t.consumedAt} < ${t.expiresAt}))`,
    ),
  ],
);
