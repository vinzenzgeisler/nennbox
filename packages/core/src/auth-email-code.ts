import { normalizeTeamEmail } from './team-email.js';
import { ProviderError } from './providers.js';
import type { StaffAccount } from './auth.js';
import {
  staffEmailCodePolicy as policy,
  type StaffEmailCodeCrypto,
  type StaffEmailCodeStore,
  type StaffEmailCodeTransaction,
  type StaffEmailBudgetLane,
} from './auth-email-code-storage.js';
import {
  advanceStaffEmailBudget,
  isStaffEmailChallengeUsable,
} from './auth-email-code-policy.js';

const accepted = Object.freeze({ status: 'accepted' as const });
const invalid = Object.freeze({ status: 'invalid_code' as const });
type Redemption =
  typeof invalid | { status: 'authenticated'; account: StaffAccount };

function normalizedEmail(input: string): string | null {
  if (input.length > 512) return null;
  try {
    return normalizeTeamEmail(input);
  } catch {
    return null;
  }
}

async function budget(
  tx: StaffEmailCodeTransaction,
  action: 'request' | 'verify',
  now: Date,
) {
  const limits: Array<[StaffEmailBudgetLane, number]> =
    action === 'request'
      ? [
          ['request-ip', policy.requestIpLimit],
          ['request-email', policy.requestEmailLimit],
        ]
      : [
          ['verify-ip', policy.verifyIpLimit],
          ['verify-email', policy.verifyEmailLimit],
        ];
  let allowed = true;
  for (const [lane, limit] of limits) {
    const next = advanceStaffEmailBudget(await tx.getBudget(lane), now, limit);
    if (next) await tx.putBudget(lane, next.value);
    if (!next?.allowed) allowed = false;
  }
  return allowed;
}

/** Domain orchestration only. No cookie, session, membership, invitation or HTTP wiring. */
export function createStaffEmailCodeService(input: {
  store: StaffEmailCodeStore;
  crypto: StaffEmailCodeCrypto;
  now: () => Date;
}) {
  const time = (clientKey: string) => {
    const now = input.now();
    // Trusted context, never a body-supplied IP or arbitrary X-Forwarded-For value.
    if (
      !/^[a-f0-9]{64}$/.test(clientKey) ||
      !Number.isFinite(now.getTime()) ||
      !Number.isFinite(new Date(now.getTime() + policy.lifetimeMs).getTime())
    )
      throw new ProviderError(
        'invalid_input',
        'Invalid authentication context',
      );
    return now;
  };
  return {
    async request(request: {
      email: string;
      clientKey: string;
      locale: 'de' | 'en';
    }) {
      time(request.clientKey);
      const email = normalizedEmail(request.email);
      if (!email) return accepted;
      return input.store.transact(
        { email, clientKey: request.clientKey },
        async (tx) => {
          // Evaluate expiry/backoff after storage locks, not before a queued wait.
          const now = time(request.clientKey);
          const permitted = await budget(tx, 'request', now);
          const previous = await tx.getChallenge();
          const elapsed = previous
            ? now.getTime() - previous.createdAt.getTime()
            : Infinity;
          // Invalid/future stored creation time is fail-closed, not a cooldown bypass.
          if (!permitted || !(elapsed >= policy.resendAfterMs)) {
            await tx.audit({ action: 'request', outcome: 'limited', now });
            return accepted;
          }
          const secret = input.crypto.issue(email);
          await tx.putChallenge({
            id: secret.id,
            codeHash: secret.codeHash,
            locale: request.locale,
            createdAt: now,
            expiresAt: new Date(now.getTime() + policy.lifetimeMs),
            attempts: 0,
            consumedAt: null,
            nextAttemptAt: null,
          });
          await tx.enqueueMail({
            recipient: email,
            challengeId: secret.id,
            locale: request.locale,
            expiresAt: new Date(now.getTime() + policy.lifetimeMs),
            idempotencyKey: 'staff-email-code:' + secret.id,
            sealedCode: secret.sealedCode,
          });
          await tx.audit({ action: 'request', outcome: 'accepted', now });
          // No account lookup, recipient eligibility, challenge ID or rate signal leaks.
          return accepted;
        },
      );
    },
    async redeem(request: {
      email: string;
      clientKey: string;
      code: string;
    }): Promise<Redemption> {
      time(request.clientKey);
      const email = normalizedEmail(request.email);
      if (!email) return invalid;
      return input.store.transact(
        { email, clientKey: request.clientKey },
        async (tx) => {
          // Evaluate expiry/backoff after storage locks, not before a queued wait.
          const now = time(request.clientKey);
          const permitted = await budget(tx, 'verify', now);
          const challenge = await tx.getChallenge();
          if (
            !permitted ||
            !challenge ||
            !isStaffEmailChallengeUsable(challenge, now)
          ) {
            await tx.audit({
              action: 'redeem',
              outcome: permitted ? 'rejected' : 'limited',
              now,
            });
            return invalid;
          }
          // Malformed codes count as failed attempts too. Backoff denials don't use another attempt.
          const matches =
            /^[0-9]{6}$/.test(request.code) &&
            input.crypto.matches(
              challenge.codeHash,
              input.crypto.digest(email, challenge.id, request.code),
            );
          const attempts = challenge.attempts + 1;
          await tx.putChallenge({
            ...challenge,
            attempts,
            consumedAt: matches ? now : null,
            nextAttemptAt: matches
              ? null
              : new Date(
                  now.getTime() + policy.backoffBaseMs * 2 ** (attempts - 1),
                ),
          });
          const account = matches
            ? await tx.resolveVerifiedAccount(challenge.locale)
            : null;
          const active =
            account?.status === 'active' &&
            account.emailVerified === true &&
            account.email === email;
          await tx.audit({
            action: 'redeem',
            outcome: active ? 'accepted' : 'rejected',
            now,
          });
          return active
            ? { status: 'authenticated' as const, account }
            : invalid;
        },
      );
    },
  };
}
