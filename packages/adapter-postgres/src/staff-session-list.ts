import { and, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import { staffSessionPolicy } from '@nennbox/core';
import type { Database } from './database.js';
import { lockStaffAccount, validStaffTime } from './staff-auth-locks.js';
import { staffSessions } from './staff-auth-schema.js';

/** Sample time after the account lock so concurrent touches cannot look future-dated. */
export function listActiveStaffSessions(
  db: Pick<Database, 'transaction'>,
  accountId: string,
  clock: () => Date,
) {
  return db.transaction(
    async (tx) => {
      const account = await lockStaffAccount(tx, accountId);
      if (!account || account.status !== 'active') return [];
      const now = clock();
      if (!validStaffTime(now)) return [];
      return tx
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
    },
    { isolationLevel: 'read committed' },
  );
}
