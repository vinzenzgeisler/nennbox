import { describe, expect, it } from 'vitest';
import { emailCodeFixture } from './auth-email-code.test-support.js';
import { createStaffEmailCodeService } from './auth-email-code.js';
import { staffEmailCodePolicy as policy } from './auth-email-code-storage.js';
import {
  advanceStaffEmailBudget,
  isStaffEmailChallengeUsable,
} from './auth-email-code-policy.js';

describe('staff email-code core service through the transactional port', () => {
  it('returns uniform acknowledgements for new, existing, disabled and invalid addresses', async () => {
    const f = emailCodeFixture();
    for (const [email, status] of [
      ['existing@example.test', 'active'],
      ['disabled@example.test', 'disabled'],
    ] as const)
      f.state().accounts.set(email, {
        id: email,
        email,
        emailVerified: true,
        displayName: 'Existing',
        locale: 'en',
        status,
      });
    for (const email of [
      f.base.email,
      'existing@example.test',
      'disabled@example.test',
      'invalid',
      'a'.repeat(513),
    ])
      expect(await f.request({ email })).toEqual({ status: 'accepted' });
    expect(f.state().mails).toHaveLength(3);
    expect(f.state().accounts.size).toBe(2);
    expect(f.creations()).toBe(0);
  });

  it('normalizes email and enqueues only a sealed, idempotent mail intent with a ten-minute challenge', async () => {
    const f = emailCodeFixture();
    const response = await f.request({ email: '  Staff@Example.Test ' });
    expect(Object.keys(response)).toEqual(['status']);
    const challenge = f.state().challenges.get(f.base.email)!;
    expect(challenge.expiresAt.getTime() - challenge.createdAt.getTime()).toBe(
      policy.lifetimeMs,
    );
    expect(challenge).toMatchObject({
      attempts: 0,
      consumedAt: null,
      nextAttemptAt: null,
    });
    expect(f.state().mails[0]).toEqual({
      recipient: f.base.email,
      challengeId: challenge.id,
      locale: 'de',
      expiresAt: challenge.expiresAt,
      idempotencyKey: 'staff-email-code:' + challenge.id,
      sealedCode: 'sealed-' + challenge.id,
    });
    expect(JSON.stringify([...f.state().challenges.values()])).not.toContain(
      f.code(),
    );
    expect(JSON.stringify(f.state().mails)).not.toContain(f.code());
    expect(JSON.stringify(f.state().audits)).not.toContain(challenge.codeHash);
  });

  it('keeps the previous code during cooldown, replaces it at the exact resend boundary', async () => {
    const f = emailCodeFixture();
    await f.request();
    const old = f.code();
    f.advance(policy.resendAfterMs - 1);
    expect(await f.request()).toEqual({ status: 'accepted' });
    expect(f.code()).toBe(old);
    f.advance(1);
    await f.request();
    expect(f.code()).not.toBe(old);
    expect(f.state().mails).toHaveLength(2);
    expect(await f.redeem(old)).toEqual({ status: 'invalid_code' });
    f.advance(policy.backoffBaseMs);
    expect(await f.redeem(f.code())).toMatchObject({ status: 'authenticated' });
  });

  it('evaluates expiry after waiting for the storage lock, not at request arrival', async () => {
    const f = emailCodeFixture();
    await f.request();
    const code = f.code();
    const queued = createStaffEmailCodeService({
      crypto: f.crypto,
      now: f.now,
      store: {
        transact: (context, run) =>
          f.store.transact(context, async (tx) => {
            f.advance(policy.lifetimeMs);
            return run(tx);
          }),
      },
    });
    expect(await queued.redeem({ ...f.base, code })).toEqual({
      status: 'invalid_code',
    });
    expect(f.creations()).toBe(0);
  });

  it('redeems once, creates a verified account atomically, grants no roles or sessions', async () => {
    const f = emailCodeFixture();
    await f.request();
    const code = f.code();
    expect(await f.redeem(code)).toEqual({
      status: 'authenticated',
      account: {
        id: 'account-' + f.base.email,
        email: f.base.email,
        emailVerified: true,
        displayName: '',
        locale: 'de',
        status: 'active',
      },
    });
    expect(await f.redeem(code)).toEqual({ status: 'invalid_code' });
    expect(f.creations()).toBe(1);
    expect(f.state().challenges.get(f.base.email)!.consumedAt).toBeInstanceOf(
      Date,
    );
  });

  it('preserves an existing profile and does not consult password or passkey lockouts', async () => {
    const f = emailCodeFixture();
    const account = {
      id: 'known',
      email: f.base.email,
      emailVerified: true as const,
      displayName: 'Keep',
      locale: 'en',
      status: 'active' as const,
    };
    f.state().accounts.set(f.base.email, account);
    await f.request();
    expect(await f.redeem(f.code())).toEqual({
      status: 'authenticated',
      account,
    });
    expect(f.creations()).toBe(0);
  });

  it('consumes valid proof but refuses disabled accounts without re-enabling them', async () => {
    const f = emailCodeFixture();
    f.state().accounts.set(f.base.email, {
      id: 'disabled',
      email: f.base.email,
      emailVerified: true,
      displayName: '',
      locale: 'de',
      status: 'disabled',
    });
    await f.request();
    expect(await f.redeem(f.code())).toEqual({ status: 'invalid_code' });
    expect(f.state().challenges.get(f.base.email)!.consumedAt).not.toBeNull();
    expect(f.state().accounts.get(f.base.email)!.status).toBe('disabled');
  });

  it.each([policy.lifetimeMs, policy.lifetimeMs + 1])(
    'rejects expiry at age %i without creating an account',
    async (age) => {
      const f = emailCodeFixture();
      await f.request();
      f.advance(age);
      expect(await f.redeem(f.code())).toEqual({ status: 'invalid_code' });
      expect(f.creations()).toBe(0);
    },
  );

  it('accepts just before expiry and rejects future or corrupt stored challenge timestamps', async () => {
    const f = emailCodeFixture();
    await f.request();
    const challenge = f.state().challenges.get(f.base.email)!;
    expect(
      isStaffEmailChallengeUsable(
        challenge,
        new Date(challenge.expiresAt.getTime() - 1),
      ),
    ).toBe(true);
    for (const patch of [
      { createdAt: new Date(challenge.createdAt.getTime() + 1) },
      { createdAt: new Date(NaN) },
      { expiresAt: new Date(NaN) },
      { expiresAt: new Date(challenge.expiresAt.getTime() + 1) },
      { attempts: -1 },
      { attempts: 0.5 },
      { nextAttemptAt: new Date(NaN) },
    ])
      expect(
        isStaffEmailChallengeUsable(
          { ...challenge, ...patch },
          challenge.createdAt,
        ),
      ).toBe(false);
  });

  it('uses exponential backoff; blocked retries do not burn another code attempt', async () => {
    const f = emailCodeFixture();
    await f.request();
    for (let attempt = 1; attempt <= policy.maxAttempts; attempt++) {
      expect(await f.redeem('bad')).toEqual({ status: 'invalid_code' });
      const row = f.state().challenges.get(f.base.email)!;
      expect(row.attempts).toBe(attempt);
      const delay = policy.backoffBaseMs * 2 ** (attempt - 1);
      expect(
        row.nextAttemptAt!.getTime() -
          (row.createdAt.getTime() +
            policy.backoffBaseMs * (2 ** (attempt - 1) - 1)),
      ).toBe(delay);
      if (attempt === 1) {
        expect(await f.redeem(f.code())).toEqual({ status: 'invalid_code' });
        expect(f.state().challenges.get(f.base.email)!.attempts).toBe(1);
      }
      f.advance(delay);
    }
    expect(await f.redeem(f.code())).toEqual({ status: 'invalid_code' });
    expect(f.creations()).toBe(0);
  });

  it('allows the fifth attempt to succeed after four failures', async () => {
    const f = emailCodeFixture();
    await f.request();
    for (let attempt = 0; attempt < 4; attempt++) {
      await f.redeem('000000');
      f.advance(policy.backoffBaseMs * 2 ** attempt);
    }
    expect(await f.redeem(f.code())).toMatchObject({ status: 'authenticated' });
    expect(f.state().challenges.get(f.base.email)!.attempts).toBe(5);
  });

  it('coalesces concurrent requests under the port lock without duplicate mail', async () => {
    const f = emailCodeFixture();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => f.request()),
    );
    expect(results).toEqual(
      Array.from({ length: 10 }, () => ({ status: 'accepted' })),
    );
    expect(f.state().mails).toHaveLength(1);
    expect(f.state().challenges.size).toBe(1);
  });

  it('serializes competing redemptions at the reference port: one proof, one account', async () => {
    const f = emailCodeFixture();
    await f.request();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => f.redeem(f.code())),
    );
    expect(
      results.filter((result) => result.status === 'authenticated'),
    ).toHaveLength(1);
    expect(f.creations()).toBe(1);
    expect(f.state().accounts.size).toBe(1);
  });

  it('rolls back challenge, budgets, outbox and audit when mail enqueue fails', async () => {
    const f = emailCodeFixture();
    const before = structuredClone(f.state());
    f.failMail(true);
    await expect(f.request()).rejects.toThrow('outbox');
    expect(f.state()).toEqual(before);
    f.failMail(false);
    await f.request();
    expect(f.state().mails).toHaveLength(1);
  });

  it('rolls back proof consumption and budget when account persistence fails; retry can redeem', async () => {
    const f = emailCodeFixture();
    await f.request();
    const before = structuredClone(f.state());
    f.failAccount(true);
    await expect(f.redeem(f.code())).rejects.toThrow('account');
    expect(f.state()).toEqual(before);
    f.failAccount(false);
    expect(await f.redeem(f.code())).toMatchObject({ status: 'authenticated' });
  });
});

describe('staff email-code shared IP/email budgets', () => {
  it('caps requests per email across IPs and resets at the exact fixed-window boundary', async () => {
    const f = emailCodeFixture();
    for (let i = 0; i < policy.requestEmailLimit; i++) {
      await f.request({ clientKey: i.toString(16).padStart(64, '0') });
      f.advance(policy.resendAfterMs);
    }
    expect(await f.request()).toEqual({ status: 'accepted' });
    expect(f.state().mails).toHaveLength(policy.requestEmailLimit);
    f.advance(
      policy.budgetWindowMs - policy.requestEmailLimit * policy.resendAfterMs,
    );
    await f.request();
    expect(f.state().mails).toHaveLength(policy.requestEmailLimit + 1);
  });

  it('caps requests per IP across email addresses with indistinguishable responses', async () => {
    const f = emailCodeFixture();
    for (let i = 0; i <= policy.requestIpLimit; i++)
      expect(await f.request({ email: 'staff' + i + '@example.test' })).toEqual(
        { status: 'accepted' },
      );
    expect(f.state().mails).toHaveLength(policy.requestIpLimit);
    await f.request({ email: 'other@example.test', clientKey: 'b'.repeat(64) });
    expect(f.state().mails).toHaveLength(policy.requestIpLimit + 1);
  });

  it('budgets missing-code verifications per email across IPs and returns the same rejection', async () => {
    const f = emailCodeFixture();
    for (let i = 0; i < policy.verifyEmailLimit; i++)
      expect(
        await f.redeem('123456', {
          clientKey: i.toString(16).padStart(64, '0'),
        }),
      ).toEqual({ status: 'invalid_code' });
    await f.request();
    expect(await f.redeem(f.code())).toEqual({ status: 'invalid_code' });
    expect(f.state().challenges.get(f.base.email)!.attempts).toBe(0);
  });

  it('budgets verification per IP across emails without using the account-existence signal', async () => {
    const f = emailCodeFixture();
    for (let i = 0; i < policy.verifyIpLimit; i++)
      await f.redeem('123456', { email: 'missing' + i + '@example.test' });
    await f.request();
    expect(await f.redeem(f.code())).toEqual({ status: 'invalid_code' });
    expect(
      await f.redeem(f.code(), { clientKey: 'b'.repeat(64) }),
    ).toMatchObject({ status: 'authenticated' });
  });

  it('fails closed on corrupt/future budget state and saturates denied counters', () => {
    const now = new Date();
    for (const state of [
      { startedAt: new Date(NaN), count: 0 },
      { startedAt: new Date(now.getTime() + 1), count: 0 },
      { startedAt: now, count: -1 },
      { startedAt: now, count: 0.5 },
    ])
      expect(advanceStaffEmailBudget(state, now, 5)).toBeNull();
    expect(
      advanceStaffEmailBudget(
        { startedAt: now, count: Number.MAX_SAFE_INTEGER },
        now,
        5,
      ),
    ).toEqual({ allowed: false, value: { startedAt: now, count: 6 } });
  });

  it('requires trusted pseudonymized client context before invoking the port', async () => {
    const f = emailCodeFixture();
    await expect(f.request({ clientKey: '127.0.0.1' })).rejects.toMatchObject({
      code: 'invalid_input',
    });
    expect(f.state().mails).toEqual([]);
  });
});
