import { describe, expect, it } from 'vitest';
import {
  effectiveStaffSessionPolicy,
  isStaffSessionActive,
  isValidStaffSessionPolicy,
  staffSessionPolicy,
  type StaffSession,
} from './auth.js';
const day = 86_400_000;
const createdAt = new Date('2027-01-01T00:00:00Z');
const session: StaffSession = {
  id: 's',
  accountId: 'a',
  tokenHash: 'hash',
  createdAt,
  lastSeenAt: createdAt,
  revokedAt: null,
};
const at = (days: number) => new Date(+createdAt + days * day);
describe('bounded club and device session policy', () => {
  it('defaults to seven days sliding and thirty days absolute', () => {
    expect(staffSessionPolicy).toEqual({
      idleTimeoutMs: 7 * day,
      absoluteTimeoutMs: 30 * day,
    });
    expect(isStaffSessionActive(session, at(6))).toBe(true);
    expect(isStaffSessionActive(session, at(7))).toBe(false);
    expect(
      isStaffSessionActive({ ...session, lastSeenAt: at(6) }, at(12)),
    ).toBe(true);
  });
  it('never slides past the absolute boundary', () => {
    expect(
      isStaffSessionActive({ ...session, lastSeenAt: at(29) }, at(30)),
    ).toBe(false);
  });
  it('uses the current club value for an already issued session', () => {
    const policy = { idleTimeoutMs: day, absoluteTimeoutMs: 90 * day };
    expect(isStaffSessionActive(session, at(1), policy)).toBe(false);
    expect(
      isStaffSessionActive(
        { ...session, lastSeenAt: at(89) },
        at(89.5),
        policy,
      ),
    ).toBe(true);
    expect(
      isStaffSessionActive(
        { ...session, lastSeenAt: at(89.5) },
        at(90),
        policy,
      ),
    ).toBe(false);
  });
  it('opt-out caps idle AND absolute time at twelve hours even when touched', () => {
    const short = { ...session, rememberMe: false };
    expect(isStaffSessionActive(short, at(0.49))).toBe(true);
    expect(
      isStaffSessionActive({ ...short, lastSeenAt: at(0.49) }, at(0.5)),
    ).toBe(false);
    expect(effectiveStaffSessionPolicy(staffSessionPolicy, false)).toEqual({
      idleTimeoutMs: day / 2,
      absoluteTimeoutMs: day / 2,
    });
  });
  it.each([0, Infinity, NaN, 91 * day, -day, day + 1])(
    'rejects invalid/unbounded absolute timeout %s',
    (absoluteTimeoutMs) => {
      const policy = { ...staffSessionPolicy, absoluteTimeoutMs };
      expect(isValidStaffSessionPolicy(policy)).toBe(false);
      expect(isStaffSessionActive(session, createdAt, policy)).toBe(false);
    },
  );
  it('revocation still wins over the longest club choice', () => {
    expect(
      isStaffSessionActive({ ...session, revokedAt: createdAt }, createdAt, {
        idleTimeoutMs: 30 * day,
        absoluteTimeoutMs: 90 * day,
      }),
    ).toBe(false);
  });
});
