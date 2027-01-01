const hour = 60 * 60 * 1000;

export interface StaffSessionPolicy {
  readonly idleTimeoutMs: number;
  readonly absoluteTimeoutMs: number;
}

export const staffSessionPolicy = Object.freeze({
  idleTimeoutMs: 7 * 24 * hour,
  absoluteTimeoutMs: 30 * 24 * hour,
});

/** Only bounded, supported club choices can reach persistence. */
export function isValidStaffSessionPolicy(
  value: unknown,
): value is StaffSessionPolicy {
  if (!value || typeof value !== 'object') return false;
  const policy = value as StaffSessionPolicy;
  return (
    [12, 24, 168, 720].some((hours) => policy.idleTimeoutMs === hours * hour) &&
    Number.isInteger(policy.absoluteTimeoutMs / (24 * hour)) &&
    policy.absoluteTimeoutMs >= 24 * hour &&
    policy.absoluteTimeoutMs <= 90 * 24 * hour
  );
}

/** Device opt-out can only shorten the club policy; never unlimited. */
export function effectiveStaffSessionPolicy(
  policy: StaffSessionPolicy,
  rememberMe = true,
): StaffSessionPolicy {
  if (!isValidStaffSessionPolicy(policy))
    throw new Error('Invalid staff session policy');
  return rememberMe
    ? policy
    : {
        idleTimeoutMs: Math.min(policy.idleTimeoutMs, 12 * hour),
        absoluteTimeoutMs: Math.min(policy.absoluteTimeoutMs, 12 * hour),
      };
}
