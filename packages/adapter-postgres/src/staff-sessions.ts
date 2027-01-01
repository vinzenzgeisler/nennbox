import { eq } from 'drizzle-orm';
import {
  boundedStaffUserAgent,
  isStaffSessionActive,
  isValidStaffSessionPolicy,
  type StaffSessionPolicy,
  ProviderError,
  staffSessionPolicy,
  type StaffSessionStore,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import { listActiveStaffSessions } from './staff-session-list.js';
import { auditStaffAuth } from './staff-session-audit.js';
import { staffSessions } from './staff-auth-schema.js';
import {
  asStaffAccount,
  lockStaffAccount,
  lockStaffSession,
  revokeStaffSessions,
  validStaffHash,
  validStaffTime,
} from './staff-auth-locks.js';

export async function insertSession(
  tx: TransactionDatabase,
  accountId: string,
  tokenHash: string,
  now: Date,
  userAgent?: string | null,
  authenticatedAt: Date | null = now,
  rememberMe = true,
) {
  const [session] = await tx
    .insert(staffSessions)
    .values({
      accountId,
      tokenHash,
      ...(rememberMe ? {} : { rememberMe: false }),
      ...(userAgent === undefined
        ? {}
        : { userAgent: boundedStaffUserAgent(userAgent) }),
      createdAt: now,
      authenticatedAt,
      lastSeenAt: now,
    })
    .returning();
  await auditStaffAuth(tx, {
    action: 'session-issued',
    accountId,
    sessionId: session!.id,
    now,
  });
  return session!;
}

export function createStaffSessionRepository(
  db: Pick<Database, 'select' | 'transaction'>,
  policy: () => Promise<StaffSessionPolicy> = async () => staffSessionPolicy,
): StaffSessionStore {
  return {
    async restrictToShortSession(tokenHash) {
      if (!validStaffHash(tokenHash)) throw new Error('Invalid session hash');
      await db.transaction(async (tx) => {
        const [owner] = await tx
          .select({ accountId: staffSessions.accountId })
          .from(staffSessions)
          .where(eq(staffSessions.tokenHash, tokenHash));
        if (!owner || !(await lockStaffAccount(tx, owner.accountId)))
          throw new Error('Session unavailable');
        await tx
          .update(staffSessions)
          .set({ rememberMe: false })
          .where(eq(staffSessions.tokenHash, tokenHash));
      });
    },
    async authenticate(input) {
      // Only supported, bounded server-supplied policies are accepted.
      if (!validStaffHash(input.tokenHash) || !isValidStaffSessionPolicy(input))
        return null;
      return db.transaction(
        async (tx) => {
          // Discovery only, without session lock: always lock account first.
          const [owner] = await tx
            .select({
              id: staffSessions.id,
              accountId: staffSessions.accountId,
            })
            .from(staffSessions)
            .where(eq(staffSessions.tokenHash, input.tokenHash));
          if (!owner) return null;
          const account = await lockStaffAccount(tx, owner.accountId);
          if (!account || account.status !== 'active') return null;
          const session = await lockStaffSession(tx, owner.accountId, owner.id);
          const now = input.now();
          if (
            !session ||
            session.tokenHash !== input.tokenHash ||
            !isStaffSessionActive(session, now, input)
          )
            return null;
          await tx
            .update(staffSessions)
            .set({ lastSeenAt: now })
            .where(eq(staffSessions.id, session.id));
          return asStaffAccount(account);
        },
        { isolationLevel: 'read committed' },
      );
    },
    async create(input) {
      if (!validStaffHash(input.tokenHash) || !validStaffTime(input.now))
        return null;
      return db.transaction(
        async (tx) => {
          const account = await lockStaffAccount(tx, input.accountId);
          if (!account || account.status !== 'active') return null;
          return insertSession(
            tx,
            account.id,
            input.tokenHash,
            input.now,
            input.userAgent,
          );
        },
        { isolationLevel: 'read committed' },
      );
    },
    async rotate(input) {
      if (!validStaffHash(input.tokenHash) || !validStaffTime(input.now))
        return null;
      return db.transaction(
        async (tx) => {
          const account = await lockStaffAccount(tx, input.accountId);
          if (!account || account.status !== 'active') return null;
          const session = await lockStaffSession(
            tx,
            account.id,
            input.sessionId,
          );
          if (
            !session ||
            session.tokenHash === input.tokenHash ||
            !isStaffSessionActive(session, input.now, await policy())
          )
            return null;
          await revokeStaffSessions(tx, account.id, input.now, session.id);
          // Cookie lifetime restarts, authentication freshness never does.
          // A unique-hash failure rolls back revocation too.
          return insertSession(
            tx,
            account.id,
            input.tokenHash,
            input.now,
            undefined,
            session.provenAt ?? session.authenticatedAt ?? null,
            session.rememberMe,
          );
        },
        { isolationLevel: 'read committed' },
      );
    },
    async revoke(accountId, sessionId, now) {
      if (!validStaffTime(now))
        throw new ProviderError('invalid_input', 'Invalid time');
      await db.transaction(
        async (tx) => {
          if (!(await lockStaffAccount(tx, accountId))) return;
          await revokeStaffSessions(tx, accountId, now, sessionId);
        },
        { isolationLevel: 'read committed' },
      );
    },
    async revokeToken(tokenHash, now) {
      if (!validStaffHash(tokenHash) || !validStaffTime(now)) return;
      await db.transaction(async (tx) => {
        const [owner] = await tx
          .select({ accountId: staffSessions.accountId })
          .from(staffSessions)
          .where(eq(staffSessions.tokenHash, tokenHash));
        if (!owner || !(await lockStaffAccount(tx, owner.accountId))) return;
        const [session] = await tx
          .select({ id: staffSessions.id })
          .from(staffSessions)
          .where(eq(staffSessions.tokenHash, tokenHash));
        if (session)
          await revokeStaffSessions(tx, owner.accountId, now, session.id);
      });
    },
    async revokeAll(accountId, now) {
      if (!validStaffTime(now))
        throw new ProviderError('invalid_input', 'Invalid time');
      await db.transaction(
        async (tx) => {
          if (!(await lockStaffAccount(tx, accountId))) return;
          await revokeStaffSessions(tx, accountId, now);
        },
        { isolationLevel: 'read committed' },
      );
    },
    listActive(accountId, now) {
      return listActiveStaffSessions(db, accountId, now, policy);
    },
    async revokeOthers(accountId, currentSessionId, now) {
      if (!validStaffTime(now))
        throw new ProviderError('invalid_input', 'Invalid time');
      await db.transaction(
        async (tx) => {
          if (!(await lockStaffAccount(tx, accountId))) return;
          await revokeStaffSessions(
            tx,
            accountId,
            now,
            undefined,
            currentSessionId,
          );
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}
