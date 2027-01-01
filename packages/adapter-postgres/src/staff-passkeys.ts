import { staffSessionPolicy, type StaffSessionPolicy } from '@nennbox/core';
import { registrationMethods } from './staff-passkey-registration.js';
import {
  asPasskey,
  passkeyAccountLimited,
  lockAccount,
  consumeChallenge,
  pruneChallenges,
} from './staff-passkey-support.js';
import { and, desc, eq } from 'drizzle-orm';
import {
  ProviderError,
  staffPasskeyPolicy,
  type StaffPasskeyStore,
} from '@nennbox/core';
import type { Database } from './database.js';
import { validStaffHash, validStaffTime } from './staff-auth-locks.js';
import { insertSession } from './staff-sessions.js';
import { auditStaffAuth } from './staff-session-audit.js';
import { proveRegistrationSession } from './staff-passkey-registration-session.js';
import {
  staffPasskeyChallenges,
  staffPasskeys,
} from './staff-passkey-schema.js';

/** Account row lock precedes challenge, passkey and session locks in every path. */
export function createStaffPasskeyRepository(
  db: Pick<Database, 'select' | 'transaction'>,
  policy: () => Promise<StaffSessionPolicy> = async () => staffSessionPolicy,
): StaffPasskeyStore {
  return {
    ...registrationMethods(db, policy),
    async list(accountId) {
      const rows = await db
        .select()
        .from(staffPasskeys)
        .where(eq(staffPasskeys.accountId, accountId))
        .orderBy(desc(staffPasskeys.createdAt));
      return rows.map(asPasskey);
    },
    async listDescriptors(accountId) {
      const rows = await db
        .select({
          id: staffPasskeys.credentialId,
          transports: staffPasskeys.transports,
        })
        .from(staffPasskeys)
        .where(eq(staffPasskeys.accountId, accountId));
      return rows;
    },
    async createAuthenticationChallenge(input) {
      if (!validStaffHash(input.tokenHash) || !validStaffTime(input.now))
        throw new ProviderError('invalid_input', 'Invalid challenge');
      await db.transaction(async (tx) => {
        if (input.stepUp && !(await lockAccount(tx, input.stepUp.accountId)))
          throw new ProviderError('invalid_input', 'Invalid account');
        await pruneChallenges(tx, input.now);
        await tx.insert(staffPasskeyChallenges).values({
          tokenHash: input.tokenHash,
          accountId: input.stepUp?.accountId ?? null,
          purpose: 'authenticate',
          challenge: input.challenge,
          createdAt: input.now,
          expiresAt: new Date(
            input.now.getTime() + staffPasskeyPolicy.challengeTimeoutMs,
          ),
        });
      });
    },
    async completeAuthentication(input) {
      if (
        !validStaffHash(input.tokenHash) ||
        !validStaffHash(input.sessionTokenHash)
      )
        return { status: 'invalid' };
      const [owner] = await db
        .select({ accountId: staffPasskeys.accountId })
        .from(staffPasskeys)
        .where(eq(staffPasskeys.credentialId, input.credentialId));
      return db.transaction(
        async (tx) => {
          if (owner && !(await lockAccount(tx, owner.accountId))) {
            await consumeChallenge(tx, {
              tokenHash: input.tokenHash,
              purpose: 'authenticate',
              now: input.now(),
            });
            return { status: 'invalid' };
          }
          const now = input.now();
          if (!validStaffTime(now)) return { status: 'invalid' };
          const expectedChallenge = await consumeChallenge(tx, {
            tokenHash: input.tokenHash,
            purpose: 'authenticate',
            ...(input.stepUp ? { accountId: input.stepUp.accountId } : {}),
            now,
          });
          if (!expectedChallenge || !owner) return { status: 'invalid' };
          if (input.stepUp && owner.accountId !== input.stepUp.accountId)
            return { status: 'invalid' };
          if (await passkeyAccountLimited(tx, owner.accountId, now))
            return { status: 'invalid' };
          const [row] = await tx
            .select()
            .from(staffPasskeys)
            .where(
              and(
                eq(staffPasskeys.accountId, owner.accountId),
                eq(staffPasskeys.credentialId, input.credentialId),
              ),
            )
            .for('update');
          if (!row) return { status: 'invalid' };
          const passkey = asPasskey(row);
          const verified = await input.verify(passkey, expectedChallenge);
          const counter = verified.newCounter;
          const cloned =
            typeof counter !== 'number' ||
            !Number.isSafeInteger(counter) ||
            counter < 0 ||
            ((passkey.counter > 0 || counter > 0) &&
              counter <= passkey.counter);
          if (!verified.verified || cloned) {
            await auditStaffAuth(tx, {
              action: 'passkey-rejected',
              outcome: 'rejected',
              accountId: owner.accountId,
              now,
            });
            return { status: 'invalid' };
          }
          await tx
            .update(staffPasskeys)
            .set({ counter, lastUsedAt: now })
            .where(eq(staffPasskeys.id, passkey.id));
          let session;
          if (input.stepUp) {
            session = await proveRegistrationSession(
              tx,
              owner.accountId,
              input.sessionTokenHash,
              input.now(),
              await policy(),
            );
            if (!session) return { status: 'invalid' };
          } else
            session = await insertSession(
              tx,
              owner.accountId,
              input.sessionTokenHash,
              now,
              input.userAgent,
            );
          await auditStaffAuth(tx, {
            action: 'passkey-authenticated',
            accountId: owner.accountId,
            sessionId: session.id,
            now,
          });
          return {
            status: 'authenticated',
            accountId: owner.accountId,
            sessionId: session.id,
          };
        },
        { isolationLevel: 'read committed' },
      );
    },
    async rename(accountId, id, name, now) {
      if (!validStaffTime(now))
        throw new ProviderError('invalid_input', 'Invalid time');
      return db.transaction(
        async (tx) => {
          if (!(await lockAccount(tx, accountId))) return false;
          const rows = await tx
            .update(staffPasskeys)
            .set({ name })
            .where(
              and(
                eq(staffPasskeys.accountId, accountId),
                eq(staffPasskeys.id, id),
              ),
            )
            .returning({ id: staffPasskeys.id });
          if (!rows[0]) return false;
          await auditStaffAuth(tx, {
            action: 'passkey-renamed',
            accountId,
            now,
          });
          return true;
        },
        { isolationLevel: 'read committed' },
      );
    },
    async remove(accountId, id, now) {
      if (!validStaffTime(now))
        throw new ProviderError('invalid_input', 'Invalid time');
      return db.transaction(
        async (tx) => {
          if (!(await lockAccount(tx, accountId))) return false;
          const rows = await tx
            .delete(staffPasskeys)
            .where(
              and(
                eq(staffPasskeys.accountId, accountId),
                eq(staffPasskeys.id, id),
              ),
            )
            .returning({ id: staffPasskeys.id });
          if (!rows[0]) return false;
          await auditStaffAuth(tx, {
            action: 'passkey-removed',
            accountId,
            now,
          });
          return true;
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}
