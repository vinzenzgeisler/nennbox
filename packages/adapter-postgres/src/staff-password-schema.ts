import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { staffAccounts } from './staff-auth-schema.js';

/** Separate optional credential; removing it never removes email-code/passkey access. */
export const staffPasswords = pgTable(
  'staff_password',
  {
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => staffAccounts.id, { onDelete: 'cascade' }),
    passwordHash: text('password_hash').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    check(
      'staff_password_hash_check',
      sql`${t.passwordHash} like '$argon2id$%' and length(${t.passwordHash}) between 80 and 256`,
    ),
    check('staff_password_time_check', sql`isfinite(${t.changedAt})`),
  ],
);
