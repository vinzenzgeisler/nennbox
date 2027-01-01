import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  isStaffSessionActive,
  staffPasskeyPolicy,
  staffSessionPolicy,
  type StaffSessionPolicy,
} from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { staffSessions } from './staff-auth-schema.js';
import { validStaffHash, validStaffTime } from './staff-auth-locks.js';
import { auditStaffAuth } from './staff-session-audit.js';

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
  policy: StaffSessionPolicy = staffSessionPolicy,
) {
  return !!(await freshRegistrationProof(
    tx,
    accountId,
    sessionTokenHash,
    now,
    policy,
  ));
}

/** Returns the original proof, so credential-change rotation cannot renew it. */
export async function freshRegistrationProof(
  tx: TransactionDatabase,
  accountId: string,
  sessionTokenHash: string,
  now: Date,
  policy: StaffSessionPolicy = staffSessionPolicy,
) {
  const session = await activeRegistrationSession(
    tx,
    accountId,
    sessionTokenHash,
    now,
    policy,
  );
  // Legacy/rotated sessions without an explicit proof fail closed. createdAt
  // describes cookie issuance and is never evidence of authentication.
  const proof = session && (session.provenAt ?? session.authenticatedAt);
  return proof &&
    proof.getTime() <= now.getTime() &&
    proof.getTime() > now.getTime() - staffPasskeyPolicy.registrationFreshnessMs
    ? proof
    : null;
}

/** Caller holds the active account lock; proof and consuming challenge commit together. */
export async function proveRegistrationSession(
  tx: TransactionDatabase,
  accountId: string,
  sessionTokenHash: string,
  now: Date,
  policy: StaffSessionPolicy = staffSessionPolicy,
) {
  const session = await activeRegistrationSession(
    tx,
    accountId,
    sessionTokenHash,
    now,
    policy,
  );
  if (!session) return null;
  await tx
    .update(staffSessions)
    .set({ provenAt: now })
    .where(eq(staffSessions.id, session.id));
  await auditStaffAuth(tx, {
    action: 'step-up-proven',
    accountId,
    sessionId: session.id,
    now,
  });
  return session;
}

async function activeRegistrationSession(
  tx: TransactionDatabase,
  accountId: string,
  sessionTokenHash: string,
  now: Date,
  policy: StaffSessionPolicy = staffSessionPolicy,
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
  return session && isStaffSessionActive(session, now, policy) ? session : null;
}
