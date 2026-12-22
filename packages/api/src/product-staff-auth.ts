import {
  createStaffEmailCodeCrypto,
  createStaffEmailCodeStore,
  createStaffSessionRepository,
  createStaffAccountRepository,
  createPostgresRegistrationRateLimiter,
  createStaffPasswordCrypto,
  createStaffPasswordRepository,
  createStaffPasswordRecovery,
} from '@nennbox/adapter-postgres';
import { createStaffEmailCodeService } from '@nennbox/core';
import { createStaffPasskeys } from './staff-webauthn.js';
import type { ProductApiOptions } from './product.js';

export function productStaffAuth(
  options: ProductApiOptions & {
    staffEmailCode: NonNullable<ProductApiOptions['staffEmailCode']>;
  },
) {
  const { db } = options;
  const crypto = createStaffEmailCodeCrypto(options.staffEmailCode.key);
  const now = () => new Date();
  const { setupToken, onSetupComplete } = options.staffEmailCode;
  return {
    canonicalOrigin: options.staffEmailCode.canonicalOrigin,
    service: createStaffEmailCodeService({
      store: createStaffEmailCodeStore(db),
      crypto,
      now,
    }),
    sessions: createStaffSessionRepository(db),
    profile: createStaffAccountRepository(db),
    passwords: {
      crypto: createStaffPasswordCrypto(),
      store: createStaffPasswordRepository(db),
      recover: createStaffPasswordRecovery(db, crypto, now),
    },
    stepUpEmail: (accountId: string, sessionTokenHash: string) =>
      createStaffEmailCodeService({
        store: createStaffEmailCodeStore(db, {
          accountId,
          sessionTokenHash,
          now,
        }),
        crypto,
        now,
      }),
    passkeys: createStaffPasskeys(
      db,
      options.staffEmailCode.canonicalOrigin,
      now,
    ),
    admission: createPostgresRegistrationRateLimiter(db),
    ...(setupToken ? { setupToken } : {}),
    ...(onSetupComplete ? { onSetupComplete } : {}),
    clientKey: crypto.clientKey,
    now,
  };
}
