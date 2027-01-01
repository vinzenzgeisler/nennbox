import { staffSessionPolicy, type StaffSessionPolicy } from '@nennbox/core';
import { and, eq } from 'drizzle-orm';
import { normalizeTeamEmail, type StaffPasswordStore } from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import { staffAccounts } from './staff-auth-schema.js';
import {
  lockStaffAccount,
  revokeStaffSessions,
  validStaffHash,
  validStaffTime,
} from './staff-auth-locks.js';
import { freshRegistrationProof } from './staff-passkey-registration-session.js';
import { staffPasswords } from './staff-password-schema.js';
import { insertSession } from './staff-sessions.js';
import { staffEmailAudit } from './staff-email-code-schema.js';

async function audit(
  tx: TransactionDatabase,
  action:
    | 'password-authenticated'
    | 'password-rejected'
    | 'password-changed'
    | 'password-reset',
  now: Date,
  accountId?: string,
) {
  await tx.insert(staffEmailAudit).values({
    action,
    outcome: action === 'password-rejected' ? 'rejected' : 'accepted',
    occurredAt: now,
    accountId: accountId ?? null,
  });
}

async function save(
  tx: TransactionDatabase,
  accountId: string,
  passwordHash: string,
  now: Date,
) {
  await tx
    .insert(staffPasswords)
    .values({ accountId, passwordHash, changedAt: now })
    .onConflictDoUpdate({
      target: staffPasswords.accountId,
      set: { passwordHash, changedAt: now },
    });
}

/** Account -> session locks, shared with revocation, disable, passkeys and role changes. */
export function createStaffPasswordRepository(
  db: Pick<Database, 'select' | 'transaction'>,
  policy: () => Promise<StaffSessionPolicy> = async () => staffSessionPolicy,
): StaffPasswordStore {
  return {
    async configured(accountId) {
      const [row] = await db
        .select({ id: staffPasswords.accountId })
        .from(staffPasswords)
        .innerJoin(
          staffAccounts,
          and(
            eq(staffAccounts.id, staffPasswords.accountId),
            eq(staffAccounts.status, 'active'),
          ),
        )
        .where(eq(staffPasswords.accountId, accountId));
      return !!row;
    },
    async set(input) {
      if (
        !validStaffHash(input.sessionTokenHash) ||
        !validStaffHash(input.replacementSessionTokenHash)
      )
        return 'invalid';
      return db.transaction(
        async (tx) => {
          const account = await lockStaffAccount(tx, input.accountId);
          if (account?.status !== 'active') return 'invalid';
          const now = input.now();
          const proof = await freshRegistrationProof(
            tx,
            account.id,
            input.sessionTokenHash,
            now,
            await policy(),
          );
          if (!proof) return 'reauthentication_required';
          await save(tx, account.id, input.passwordHash, now);
          await revokeStaffSessions(tx, account.id, now);
          await insertSession(
            tx,
            account.id,
            input.replacementSessionTokenHash,
            now,
            input.userAgent,
            proof,
          );
          await audit(tx, 'password-changed', now, account.id);
          return 'updated';
        },
        { isolationLevel: 'read committed' },
      );
    },
    async signIn(input) {
      if (!validStaffHash(input.sessionTokenHash)) return false;
      let email: string;
      try {
        email = normalizeTeamEmail(input.email);
      } catch {
        email = '';
      }
      return db.transaction(
        async (tx) => {
          const [owner] = await tx
            .select({ id: staffAccounts.id })
            .from(staffAccounts)
            .where(eq(staffAccounts.email, email));
          const account = owner ? await lockStaffAccount(tx, owner.id) : null;
          const [credential] = account
            ? await tx
                .select()
                .from(staffPasswords)
                .where(eq(staffPasswords.accountId, account.id))
            : [];
          // Same-cost verification for unknown, disabled and password-less accounts.
          const verification = await input.verify(
            account?.status === 'active'
              ? (credential?.passwordHash ?? null)
              : null,
          );
          const matches =
            typeof verification === 'boolean'
              ? verification
              : verification.verified;
          const now = input.now();
          if (!validStaffTime(now)) return false;
          if (!matches || account?.status !== 'active') {
            await audit(tx, 'password-rejected', now, account?.id);
            return false;
          }
          if (typeof verification !== 'boolean' && verification.replacementHash)
            await save(tx, account.id, verification.replacementHash, now);
          await insertSession(
            tx,
            account.id,
            input.sessionTokenHash,
            now,
            input.userAgent,
          );
          await audit(tx, 'password-authenticated', now, account.id);
          return true;
        },
        { isolationLevel: 'read committed' },
      );
    },
    async reset(input) {
      if (!validStaffHash(input.sessionTokenHash)) return false;
      return db.transaction(
        async (tx) => {
          const account = await lockStaffAccount(tx, input.accountId);
          const now = input.now();
          if (account?.status !== 'active' || !validStaffTime(now))
            return false;
          await save(tx, account.id, input.passwordHash, now);
          await revokeStaffSessions(tx, account.id, now);
          await insertSession(
            tx,
            account.id,
            input.sessionTokenHash,
            now,
            input.userAgent,
          );
          await audit(tx, 'password-reset', now, account.id);
          return true;
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}
