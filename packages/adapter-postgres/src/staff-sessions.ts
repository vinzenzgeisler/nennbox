import { and, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import {
  boundedStaffUserAgent,
  isStaffSessionActive,
  ProviderError,
  staffSessionPolicy,
  type StaffSessionStore,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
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
) {
  const [session] = await tx
    .insert(staffSessions)
    .values({
      accountId,
      tokenHash,
      ...(userAgent === undefined
        ? {}
        : { userAgent: boundedStaffUserAgent(userAgent) }),
      createdAt: now,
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
): StaffSessionStore {
  return {
    async authenticate(input) {
      // The public port accepts timeouts, but persistence must never weaken policy.
      if (
        !validStaffHash(input.tokenHash) ||
        input.idleTimeoutMs !== staffSessionPolicy.idleTimeoutMs ||
        input.absoluteTimeoutMs !== staffSessionPolicy.absoluteTimeoutMs
      )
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
            !isStaffSessionActive(session, now)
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
            !isStaffSessionActive(session, input.now)
          )
            return null;
          await revokeStaffSessions(tx, account.id, input.now, session.id);
          // A unique-hash failure rolls back revocation too. New sign-in lifetime.
          return insertSession(tx, account.id, input.tokenHash, input.now);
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
    async listActive(accountId, now) {
      if (!validStaffTime(now)) return [];
      const rows = await db
        .select()
        .from(staffSessions)
        .where(
          and(
            eq(staffSessions.accountId, accountId),
            isNull(staffSessions.revokedAt),
            lte(staffSessions.createdAt, now),
            lte(staffSessions.lastSeenAt, now),
            gt(
              staffSessions.lastSeenAt,
              new Date(now.getTime() - staffSessionPolicy.idleTimeoutMs),
            ),
            gt(
              staffSessions.createdAt,
              new Date(now.getTime() - staffSessionPolicy.absoluteTimeoutMs),
            ),
          ),
        )
        .orderBy(desc(staffSessions.lastSeenAt));
      return rows;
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
