import {
  normalizeTeamEmail,
  ProviderError,
  type StaffAccountRepository,
} from '@nennbox/core';
import { and, eq } from 'drizzle-orm';
import type { Database } from './database.js';
import { staffAccounts } from './staff-auth-schema.js';
import { userIdentities } from './schema/organization.js';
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
    async getProfile(accountId) {
      return db.transaction(async (tx) => {
        const account = await lockStaffAccount(tx, accountId);
        return account?.status === 'active' ? asStaffAccount(account) : null;
      });
    },
    async updateProfile(accountId, profile) {
      const displayName = profile.displayName.trim();
      if (
        !displayName ||
        displayName.length > 120 ||
        Array.from(displayName).some(
          (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
        ) ||
        !['de', 'en'].includes(profile.locale)
      )
        throw new ProviderError('invalid_input', 'Invalid profile');
      return db.transaction(async (tx) => {
        const account = await lockStaffAccount(tx, accountId);
        if (account?.status !== 'active') return null;
        const [updated] = await tx
          .update(staffAccounts)
          .set({ displayName, locale: profile.locale })
          .where(eq(staffAccounts.id, accountId))
          .returning();
        await tx
          .update(userIdentities)
          .set({ displayName, updatedAt: new Date() })
          .where(
            and(
              eq(userIdentities.issuer, 'nennbox'),
              eq(userIdentities.subject, accountId),
            ),
          );
        return asStaffAccount(updated!);
      });
    },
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
