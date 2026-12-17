import { staffEmailAudit } from './staff-email-code-schema.js';
import { and, eq, gt, isNull, lt, inArray } from 'drizzle-orm';
import { staffPasskeyPolicy, type StaffPasskey } from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { lockStaffAccount } from './staff-auth-locks.js';
import {
  staffPasskeys,
  staffPasskeyChallenges,
} from './staff-passkey-schema.js';

export function asPasskey(
  row: typeof staffPasskeys.$inferSelect,
): StaffPasskey {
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

export async function lockAccount(tx: TransactionDatabase, accountId: string) {
  const account = await lockStaffAccount(tx, accountId);
  return account?.status === 'active' ? account : null;
}

export async function consumeChallenge(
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

export async function pruneChallenges(tx: TransactionDatabase, now: Date) {
  await tx
    .delete(staffPasskeyChallenges)
    .where(
      lt(
        staffPasskeyChallenges.expiresAt,
        new Date(now.getTime() - 86_400_000),
      ),
    );
}

/** Called under the account lock, so attempts across credentials are serialized. */
export async function passkeyAccountLimited(
  tx: TransactionDatabase,
  accountId: string,
  now: Date,
) {
  const attempts = await tx
    .select({ id: staffEmailAudit.id })
    .from(staffEmailAudit)
    .where(
      and(
        eq(staffEmailAudit.accountId, accountId),
        inArray(staffEmailAudit.action, [
          'passkey-authenticated',
          'passkey-rejected',
        ]),
        gt(staffEmailAudit.occurredAt, new Date(now.getTime() - 60_000)),
      ),
    )
    .limit(10);
  return attempts.length >= 10;
}

export async function passkeyAccountFull(
  tx: TransactionDatabase,
  accountId: string,
) {
  const existing = await tx
    .select({ id: staffPasskeys.id })
    .from(staffPasskeys)
    .where(eq(staffPasskeys.accountId, accountId))
    .limit(staffPasskeyPolicy.maxPerAccount);
  return existing.length >= staffPasskeyPolicy.maxPerAccount;
}
