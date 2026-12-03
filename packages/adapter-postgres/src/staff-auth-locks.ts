import { and, eq, isNull } from 'drizzle-orm';
import type { StaffAccount } from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { auditStaffAuth } from './staff-session-audit.js';
import { staffAccounts, staffSessions } from './staff-auth-schema.js';

/**
 * Global order for ALL staff session writes: account FOR UPDATE, then session.
 * Token lookup may read ownership before this lock, but must re-read the session
 * under lock. Ownership/creation time never change; no session-first write exists.
 * READ COMMITTED's locking reads see a waiting writer's committed revocation.
 */
export async function lockStaffAccount(tx: TransactionDatabase, id: string) {
  const [account] = await tx
    .select()
    .from(staffAccounts)
    .where(eq(staffAccounts.id, id))
    .for('update');
  return account;
}

export async function lockStaffSession(
  tx: TransactionDatabase,
  accountId: string,
  sessionId: string,
) {
  const [session] = await tx
    .select()
    .from(staffSessions)
    .where(
      and(
        eq(staffSessions.accountId, accountId),
        eq(staffSessions.id, sessionId),
      ),
    )
    .for('update');
  return session;
}

export async function revokeStaffSessions(
  tx: TransactionDatabase,
  accountId: string,
  now: Date,
  sessionId?: string,
) {
  const revoked = await tx
    .update(staffSessions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(staffSessions.accountId, accountId),
        isNull(staffSessions.revokedAt),
        sessionId === undefined ? undefined : eq(staffSessions.id, sessionId),
      ),
    )
    .returning({ id: staffSessions.id });
  for (const session of revoked)
    await auditStaffAuth(tx, {
      action: 'session-revoked',
      accountId,
      sessionId: session.id,
      now,
    });
}

export function asStaffAccount(
  account: typeof staffAccounts.$inferSelect,
): StaffAccount {
  return {
    id: account.id,
    email: account.email,
    emailVerified: true,
    displayName: account.displayName,
    locale: account.locale,
    status: account.status,
  };
}

export function validStaffTime(now: Date): boolean {
  return Number.isFinite(now.getTime());
}

export function validStaffHash(hash: string): boolean {
  return /^[0-9a-f]{64}$/.test(hash);
}
