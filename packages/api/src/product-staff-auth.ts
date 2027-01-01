import {
  createStaffEmailCodeCrypto,
  createStaffEmailCodeStore,
  createStaffSessionRepository,
  createStaffSessionPolicyRepository,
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
  if (options.edition.deploymentMode !== 'community')
    throw new Error('Staff sessions require Community');
  const sessionSettings = createStaffSessionPolicyRepository(
    db,
    options.edition.organizationId,
  );
  const { setupToken, onSetupComplete } = options.staffEmailCode;
  return {
    canonicalOrigin: options.staffEmailCode.canonicalOrigin,
    service: createStaffEmailCodeService({
      store: createStaffEmailCodeStore(db),
      crypto,
      now,
    }),
    sessionSettings,
    sessions: createStaffSessionRepository(db, sessionSettings.get),
    profile: createStaffAccountRepository(db),
    passwords: {
      crypto: createStaffPasswordCrypto(),
      store: createStaffPasswordRepository(db, sessionSettings.get),
      recover: createStaffPasswordRecovery(db, crypto, now),
    },
    stepUpEmail: (accountId: string, sessionTokenHash: string) =>
      createStaffEmailCodeService({
        store: createStaffEmailCodeStore(
          db,
          {
            accountId,
            sessionTokenHash,
            now,
          },
          sessionSettings.get,
        ),
        crypto,
        now,
      }),
    passkeys: createStaffPasskeys(
      db,
      options.staffEmailCode.canonicalOrigin,
      now,
      sessionSettings.get,
    ),
    admission: createPostgresRegistrationRateLimiter(db),
    ...(setupToken ? { setupToken } : {}),
    ...(onSetupComplete ? { onSetupComplete } : {}),
    clientKey: crypto.clientKey,
    now,
  };
}
