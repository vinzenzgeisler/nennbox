import {
  createStaffEmailCodeService,
  type StaffEmailCodeCrypto,
  type StaffPasswordRecovery,
} from '@nennbox/core';
import type { Database } from './database.js';
import { createStaffEmailCodeStore } from './staff-email-codes.js';
import { createStaffPasswordRepository } from './staff-passwords.js';

/** Nested repositories use savepoints inside this outer proof/mutation transaction.
 * Hashing is deliberately done by the caller before consuming the mail proof. */
export function createStaffPasswordRecovery(
  db: Pick<Database, 'transaction'>,
  crypto: StaffEmailCodeCrypto,
  now: () => Date,
): StaffPasswordRecovery {
  return (input) =>
    db.transaction(
      async (tx) => {
        const proof = await createStaffEmailCodeService({
          store: createStaffEmailCodeStore(tx),
          crypto,
          now,
        }).redeem(input);
        if (proof.status !== 'authenticated') return false;
        const changed = await createStaffPasswordRepository(tx).reset({
          accountId: proof.account.id,
          passwordHash: input.passwordHash,
          sessionTokenHash: input.sessionTokenHash,
          ...(input.userAgent ? { userAgent: input.userAgent } : {}),
          now,
        });
        if (!changed) throw new Error('Password recovery unavailable');
        return true;
      },
      { isolationLevel: 'read committed' },
    );
}
