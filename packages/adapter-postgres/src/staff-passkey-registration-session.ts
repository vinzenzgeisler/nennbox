import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { isStaffSessionActive, staffPasskeyPolicy } from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { staffSessions } from './staff-auth-schema.js';
import { validStaffHash, validStaffTime } from './staff-auth-locks.js';

/** Registration-only domain separation; no raw session token is persisted. */
export function registrationTokenHash(
  tokenHash: string,
  sessionTokenHash: string,
) {
  return createHash('sha256')
    .update('staff-passkey-registration\0')
    .update(tokenHash)
    .update('\0')
    .update(sessionTokenHash)
    .digest('hex');
}

/** Caller must hold the account lock, matching session issuance/revocation order. */
export async function freshRegistrationSession(
  tx: TransactionDatabase,
  accountId: string,
  sessionTokenHash: string,
  now: Date,
) {
  if (!validStaffHash(sessionTokenHash) || !validStaffTime(now)) return false;
  const [session] = await tx
    .select()
    .from(staffSessions)
    .where(
      and(
        eq(staffSessions.accountId, accountId),
        eq(staffSessions.tokenHash, sessionTokenHash),
      ),
    )
    .for('update');
  return (
    !!session &&
    isStaffSessionActive(session, now) &&
    session.createdAt.getTime() <= now.getTime() &&
    session.createdAt.getTime() >=
      now.getTime() - staffPasskeyPolicy.registrationFreshnessMs
  );
}
