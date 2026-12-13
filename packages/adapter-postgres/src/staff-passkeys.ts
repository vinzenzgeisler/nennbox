import { and, desc, eq, gt, isNull, lt } from 'drizzle-orm';
import {
  ProviderError,
  staffPasskeyPolicy,
  type StaffPasskey,
  type StaffPasskeyStore,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import {
  lockStaffAccount,
  lockStaffSession,
  validStaffHash,
  validStaffTime,
} from './staff-auth-locks.js';
import { insertSession } from './staff-sessions.js';
import { auditStaffAuth } from './staff-session-audit.js';
import {
  staffPasskeyChallenges,
  staffPasskeys,
} from './staff-passkey-schema.js';

function asPasskey(row: typeof staffPasskeys.$inferSelect): StaffPasskey {
  return {
    id: row.id,
    accountId: row.accountId,
    credentialId: row.credentialId,
    publicKey: row.publicKey,
    counter: row.counter,
    transports: row.transports,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

async function lockAccount(tx: TransactionDatabase, accountId: string) {
  const account = await lockStaffAccount(tx, accountId);
  return account?.status === 'active' ? account : null;
}

async function consumeChallenge(
  tx: TransactionDatabase,
  input: {
    tokenHash: string;
    purpose: 'register' | 'authenticate';
    accountId?: string;
    now: Date;
  },
): Promise<string | null> {
  const [row] = await tx
    .update(staffPasskeyChallenges)
    .set({ consumedAt: input.now })
    .where(
      and(
        eq(staffPasskeyChallenges.tokenHash, input.tokenHash),
        eq(staffPasskeyChallenges.purpose, input.purpose),
        input.accountId
          ? eq(staffPasskeyChallenges.accountId, input.accountId)
          : undefined,
        isNull(staffPasskeyChallenges.consumedAt),
        gt(staffPasskeyChallenges.expiresAt, input.now),
      ),
    )
    .returning({ challenge: staffPasskeyChallenges.challenge });
  return row?.challenge ?? null;
}

async function pruneChallenges(tx: TransactionDatabase, now: Date) {
  await tx
    .delete(staffPasskeyChallenges)
    .where(
      lt(
        staffPasskeyChallenges.expiresAt,
        new Date(now.getTime() - 86_400_000),
      ),
    );
}

/** Account row lock precedes challenge, passkey and session locks in every path. */
export function createStaffPasskeyRepository(
  db: Pick<Database, 'select' | 'transaction'>,
): StaffPasskeyStore {
  return {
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
    async createRegistrationChallenge(input) {
      if (!validStaffHash(input.tokenHash) || !validStaffTime(input.now))
        return false;
      return db.transaction(
        async (tx) => {
          if (!(await lockAccount(tx, input.accountId))) return false;
          await pruneChallenges(tx, input.now);
          const pending = await tx
            .select({ id: staffPasskeyChallenges.id })
            .from(staffPasskeyChallenges)
            .where(
              and(
                eq(staffPasskeyChallenges.accountId, input.accountId),
                eq(staffPasskeyChallenges.purpose, 'register'),
                isNull(staffPasskeyChallenges.consumedAt),
                gt(staffPasskeyChallenges.expiresAt, input.now),
              ),
            )
            .for('update');
          if (pending.length >= 10) return false;
          await tx.insert(staffPasskeyChallenges).values({
            tokenHash: input.tokenHash,
            accountId: input.accountId,
            purpose: 'register',
            challenge: input.challenge,
            createdAt: input.now,
            expiresAt: new Date(
              input.now.getTime() + staffPasskeyPolicy.challengeTimeoutMs,
            ),
          });
          return true;
        },
        { isolationLevel: 'read committed' },
      );
    },
    async createAuthenticationChallenge(input) {
      if (!validStaffHash(input.tokenHash) || !validStaffTime(input.now))
        throw new ProviderError('invalid_input', 'Invalid challenge');
      await db.transaction(async (tx) => {
        await pruneChallenges(tx, input.now);
        await tx.insert(staffPasskeyChallenges).values({
          tokenHash: input.tokenHash,
          accountId: null,
          purpose: 'authenticate',
          challenge: input.challenge,
          createdAt: input.now,
          expiresAt: new Date(
            input.now.getTime() + staffPasskeyPolicy.challengeTimeoutMs,
          ),
        });
      });
    },
    async completeRegistration(input) {
      if (!validStaffHash(input.tokenHash)) return { status: 'invalid' };
      return db.transaction(
        async (tx) => {
          if (!(await lockAccount(tx, input.accountId)))
            return { status: 'invalid' };
          const now = input.now();
          if (!validStaffTime(now)) return { status: 'invalid' };
          const expectedChallenge = await consumeChallenge(tx, {
            tokenHash: input.tokenHash,
            purpose: 'register',
            accountId: input.accountId,
            now,
          });
          if (!expectedChallenge) return { status: 'invalid' };
          const verified = await input.verify(expectedChallenge);
          if (
            !verified.verified ||
            !verified.credential ||
            !verified.deviceType
          ) {
            await auditStaffAuth(tx, {
              action: 'passkey-rejected',
              accountId: input.accountId,
              now,
            });
            return { status: 'invalid' };
          }
          const credential = verified.credential;
          const inserted = await tx
            .insert(staffPasskeys)
            .values({
              accountId: input.accountId,
              credentialId: credential.id,
              publicKey: Buffer.from(credential.publicKey).toString(
                'base64url',
              ),
              counter: credential.counter,
              transports: [...(credential.transports ?? [])],
              name: input.name,
              deviceType: verified.deviceType,
              backedUp: verified.backedUp ?? false,
              createdAt: now,
            })
            .onConflictDoNothing({ target: staffPasskeys.credentialId })
            .returning();
          if (!inserted[0]) return { status: 'invalid' };
          await auditStaffAuth(tx, {
            action: 'passkey-registered',
            accountId: input.accountId,
            now,
          });
          return { status: 'registered', passkey: asPasskey(inserted[0]) };
        },
        { isolationLevel: 'read committed' },
      );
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
            now,
          });
          if (!expectedChallenge || !owner) return { status: 'invalid' };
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
              accountId: owner.accountId,
              now,
            });
            return { status: 'invalid' };
          }
          await tx
            .update(staffPasskeys)
            .set({ counter, lastUsedAt: now })
            .where(eq(staffPasskeys.id, passkey.id));
          const session = await insertSession(
            tx,
            owner.accountId,
            input.sessionTokenHash,
            now,
            input.userAgent,
          );
          await lockStaffSession(tx, owner.accountId, session.id);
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
