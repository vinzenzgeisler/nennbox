import {
  normalizeTeamEmail,
  ProviderError,
  type StaffAccountRepository,
} from '@nennbox/core';
import { eq } from 'drizzle-orm';
import type { Database } from './database.js';
import { staffAccounts } from './staff-auth-schema.js';
import {
  asStaffAccount,
  lockStaffAccount,
  revokeStaffSessions,
  validStaffTime,
} from './staff-auth-locks.js';

/** Trusted internal persistence only, never an unauthenticated account-creation API. */
export function createStaffAccountRepository(
  db: Pick<Database, 'insert' | 'transaction'>,
): StaffAccountRepository {
  return {
    async createVerified(input) {
      const email = normalizeTeamEmail(input.email);
      const [row] = await db
        .insert(staffAccounts)
        .values({
          email,
          displayName: input.displayName,
          locale: input.locale,
        })
        .returning();
      // No email upsert: duplicates must not overwrite/enable an existing identity.
      return asStaffAccount(row!);
    },
    async disable(accountId, now) {
      if (!validStaffTime(now))
        throw new ProviderError('invalid_input', 'Invalid time');
      await db.transaction(
        async (tx) => {
          if (!(await lockStaffAccount(tx, accountId))) return;
          await tx
            .update(staffAccounts)
            .set({ status: 'disabled' })
            .where(eq(staffAccounts.id, accountId));
          await revokeStaffSessions(tx, accountId, now);
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}
