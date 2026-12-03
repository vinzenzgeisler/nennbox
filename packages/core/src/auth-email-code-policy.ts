import {
  staffEmailCodePolicy as policy,
  type StaffEmailBudget,
  type StaffEmailChallenge,
} from './auth-email-code-storage.js';

/** Fixed windows count every attempt, including denied requests, without overflow. */
export function advanceStaffEmailBudget(
  current: StaffEmailBudget | null,
  now: Date,
  limit: number,
): { allowed: boolean; value: StaffEmailBudget } | null {
  const time = now.getTime();
  if (!Number.isFinite(time) || !Number.isSafeInteger(limit) || limit < 1)
    return null;
  if (
    current &&
    (!Number.isFinite(current.startedAt.getTime()) ||
      current.startedAt > now ||
      !Number.isSafeInteger(current.count) ||
      current.count < 0)
  )
    return null;
  const fresh =
    !current || time - current.startedAt.getTime() >= policy.budgetWindowMs;
  const count = fresh ? 1 : Math.min(current.count + 1, limit + 1);
  return {
    allowed: count <= limit,
    value: {
      startedAt: fresh ? now : current.startedAt,
      count,
    },
  };
}

export function isStaffEmailChallengeUsable(
  challenge: StaffEmailChallenge,
  now: Date,
): boolean {
  const created = challenge.createdAt.getTime();
  const expires = challenge.expiresAt.getTime();
  const time = now.getTime();
  return (
    challenge.consumedAt === null &&
    [created, expires, time].every(Number.isFinite) &&
    created <= time &&
    time < expires &&
    expires - created === policy.lifetimeMs &&
    Number.isSafeInteger(challenge.attempts) &&
    challenge.attempts >= 0 &&
    challenge.attempts < policy.maxAttempts &&
    (challenge.nextAttemptAt === null ||
      (Number.isFinite(challenge.nextAttemptAt.getTime()) &&
        challenge.nextAttemptAt <= now))
  );
}
