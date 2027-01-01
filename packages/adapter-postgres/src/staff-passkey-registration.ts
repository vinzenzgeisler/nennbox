import { staffSessionPolicy, type StaffSessionPolicy } from '@nennbox/core';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { staffPasskeyPolicy, type StaffPasskeyStore } from '@nennbox/core';
import type { Database } from './database.js';
import { validStaffHash, validStaffTime } from './staff-auth-locks.js';
import {
  freshRegistrationSession,
  registrationTokenHash,
} from './staff-passkey-registration-session.js';
import {
  asPasskey,
  passkeyAccountFull,
  lockAccount,
  consumeChallenge,
  pruneChallenges,
} from './staff-passkey-support.js';
import {
  staffPasskeyChallenges,
  staffPasskeys,
} from './staff-passkey-schema.js';
import { auditStaffAuth } from './staff-session-audit.js';

export function registrationMethods(
  db: Pick<Database, 'select' | 'transaction'>,
  policy: () => Promise<StaffSessionPolicy> = async () => staffSessionPolicy,
): Pick<
  StaffPasskeyStore,
  'createRegistrationChallenge' | 'completeRegistration'
> {
  return {
    async createRegistrationChallenge(input) {
      if (!validStaffHash(input.tokenHash) || !validStaffTime(input.now))
        return false;
      return db.transaction(
        async (tx) => {
          if (!(await lockAccount(tx, input.accountId))) return false;
          if (
            !(await freshRegistrationSession(
              tx,
              input.accountId,
              input.sessionTokenHash,
              input.now,
              await policy(),
            ))
          )
            return 'reauthentication_required' as const;
          if (await passkeyAccountFull(tx, input.accountId)) return false;
          await pruneChallenges(tx, input.now);
          const pending = await tx
            .select({ id: staffPasskeyChallenges.id })
            .from(staffPasskeyChallenges)
            .where(
              and(
                eq(staffPasskeyChallenges.accountId, input.accountId),
                eq(staffPasskeyChallenges.purpose, 'register'),
                isNull(staffPasskeyChallenges.consumedAt),
                gt(staffPasskeyChallenges.expiresAt, input.now),
              ),
            )
            .for('update');
          if (pending.length >= 10) return false;
          await tx.insert(staffPasskeyChallenges).values({
            tokenHash: registrationTokenHash(
              input.tokenHash,
              input.sessionTokenHash,
            ),
            accountId: input.accountId,
            purpose: 'register',
            challenge: input.challenge,
            createdAt: input.now,
            expiresAt: new Date(
              input.now.getTime() + staffPasskeyPolicy.challengeTimeoutMs,
            ),
          });
          return true;
        },
        { isolationLevel: 'read committed' },
      );
    },
    async completeRegistration(input) {
      if (!validStaffHash(input.tokenHash)) return { status: 'invalid' };
      return db.transaction(
        async (tx) => {
          if (!(await lockAccount(tx, input.accountId)))
            return { status: 'invalid' };
          const now = input.now();
          if (!validStaffTime(now)) return { status: 'invalid' };
          if (
            !(await freshRegistrationSession(
              tx,
              input.accountId,
              input.sessionTokenHash,
              now,
              await policy(),
            ))
          )
            return { status: 'reauthentication_required' };
          const expectedChallenge = await consumeChallenge(tx, {
            tokenHash: registrationTokenHash(
              input.tokenHash,
              input.sessionTokenHash,
            ),
            purpose: 'register',
            accountId: input.accountId,
            now,
          });
          if (!expectedChallenge) return { status: 'invalid' };
          const verified = await input.verify(expectedChallenge);
          if (
            !verified.verified ||
            !verified.credential ||
            !verified.deviceType
          ) {
            await auditStaffAuth(tx, {
              action: 'passkey-rejected',
              outcome: 'rejected',
              accountId: input.accountId,
              now,
            });
            return { status: 'invalid' };
          }
          if (
            !(await freshRegistrationSession(
              tx,
              input.accountId,
              input.sessionTokenHash,
              input.now(),
              await policy(),
            ))
          )
            return { status: 'reauthentication_required' };
          if (await passkeyAccountFull(tx, input.accountId))
            return { status: 'invalid' };
          const credential = verified.credential;
          const inserted = await tx
            .insert(staffPasskeys)
            .values({
              accountId: input.accountId,
              credentialId: credential.id,
              publicKey: Buffer.from(credential.publicKey).toString(
                'base64url',
              ),
              counter: credential.counter,
              transports: [...(credential.transports ?? [])],
              name: input.name,
              deviceType: verified.deviceType,
              backedUp: verified.backedUp ?? false,
              createdAt: now,
            })
            .onConflictDoNothing({ target: staffPasskeys.credentialId })
            .returning();
          if (!inserted[0]) return { status: 'invalid' };
          await auditStaffAuth(tx, {
            action: 'passkey-registered',
            accountId: input.accountId,
            now,
          });
          return { status: 'registered', passkey: asPasskey(inserted[0]) };
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}
