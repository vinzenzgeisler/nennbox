import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  staffPasskeyPolicy,
  staffSessionPolicy,
  type StaffPasskeyStore,
} from '@nennbox/core';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffPasskeyRepository } from './staff-passkeys.js';
import { createStaffSessionRepository } from './staff-sessions.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const hash = () => randomUUID().replaceAll('-', '').repeat(2);
const now = new Date('2026-12-01T10:00:00Z');
const challenge = () => randomUUID().replaceAll('-', '');

describe.skipIf(!url)('PostgreSQL passkey persistence boundaries', () => {
  let pool: Pool;
  let store: StaffPasskeyStore;
  const accountIds: string[] = [];
  const authenticationHashes: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    pool = new Pool({ connectionString: url!, max: 4 });
    store = createStaffPasskeyRepository(drizzle(pool));
  }, 60_000);
  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query(
        'delete from staff_passkey_challenge where token_hash = any($1::text[])',
        [authenticationHashes],
      );
      await pool.query(
        'delete from staff_email_audit where account_id = any($1::uuid[])',
        [accountIds],
      );
      await pool.query('delete from staff_account where id = any($1::uuid[])', [
        accountIds,
      ]);
    } finally {
      await pool.end();
    }
  });

  async function account() {
    const value = await createStaffAccountRepository(
      drizzle(pool),
    ).createVerified({
      email: randomUUID() + '@example.test',
      displayName: 'Passkey test',
      locale: 'de',
    });
    accountIds.push(value.id);
    return value;
  }
  async function registration(accountId: string, credentialId = challenge()) {
    const tokenHash = hash();
    const sessionTokenHash = hash();
    await createStaffSessionRepository(drizzle(pool)).create({
      accountId,
      tokenHash: sessionTokenHash,
      now,
    });
    const expected = challenge();
    expect(
      await store.createRegistrationChallenge({
        accountId,
        sessionTokenHash,
        tokenHash,
        challenge: expected,
        now,
      }),
    ).toBe(true);
    const verify = vi.fn(async () => ({
      verified: true,
      credential: {
        id: credentialId,
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0,
        transports: ['internal'],
      },
      deviceType: 'multiDevice' as const,
      backedUp: true,
    }));
    return {
      accountId,
      sessionTokenHash,
      tokenHash,
      name: 'Laptop',
      now: () => now,
      verify,
      expected,
    };
  }
  async function registered(accountId: string) {
    const input = await registration(accountId);
    const result = await store.completeRegistration(input);
    expect(result.status).toBe('registered');
    if (result.status !== 'registered') throw new Error('Registration failed');
    // Setup enrollment is not a device under test. Keep device-count assertions exact.
    await sessions().revokeToken(input.sessionTokenHash, now);
    return result.passkey;
  }
  async function authentication(credentialId: string, newCounter = 1) {
    const tokenHash = hash();
    authenticationHashes.push(tokenHash);
    const expected = challenge();
    await store.createAuthenticationChallenge({
      tokenHash,
      challenge: expected,
      now,
    });
    const verify = vi.fn(async () => ({ verified: true, newCounter }));
    return {
      credentialId,
      tokenHash,
      sessionTokenHash: hash(),
      now: () => now,
      verify,
      expected,
    };
  }
  const sessions = () => createStaffSessionRepository(drizzle(pool));
  const authenticate = (tokenHash: string) =>
    sessions().authenticate({
      tokenHash,
      now: () => now,
      ...staffSessionPolicy,
    });

  it('serializes competing registration completions to one credential and burns the challenge', async () => {
    const owner = await account();
    const input = await registration(owner.id);
    const results = await Promise.all([
      store.completeRegistration(input),
      store.completeRegistration(input),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([
      'invalid',
      'registered',
    ]);
    expect(input.verify).toHaveBeenCalledExactlyOnceWith(input.expected);
    expect(await store.completeRegistration(input)).toEqual({
      status: 'invalid',
    });
    expect(await store.list(owner.id)).toMatchObject([
      {
        accountId: owner.id,
        publicKey: 'AQID',
        counter: 0,
        name: 'Laptop',
        transports: ['internal'],
        backedUp: true,
        lastUsedAt: null,
      },
    ]);
  });

  it('rejects registration at the exact expiry without invoking verification', async () => {
    const owner = await account();
    const input = await registration(owner.id);
    // Keep session proof fresh so this specifically exercises challenge expiry.
    await pool.query(
      'update staff_session set proven_at=$1 where token_hash=$2',
      [new Date(now.getTime() + 60_000), input.sessionTokenHash],
    );
    expect(
      await store.completeRegistration({
        ...input,
        now: () =>
          new Date(now.getTime() + staffPasskeyPolicy.challengeTimeoutMs),
      }),
    ).toEqual({ status: 'invalid' });
    expect(input.verify).not.toHaveBeenCalled();
    expect(await store.list(owner.id)).toEqual([]);
  });

  it('consumes rejected registration and authentication proofs exactly once', async () => {
    const owner = await account();
    const input = await registration(owner.id);
    const reject = vi.fn(async () => ({ verified: false }));
    expect(
      await store.completeRegistration({ ...input, verify: reject }),
    ).toEqual({ status: 'invalid' });
    expect(await store.completeRegistration(input)).toEqual({
      status: 'invalid',
    });
    expect(input.verify).not.toHaveBeenCalled();
    const passkey = await registered(owner.id);
    const auth = await authentication(passkey.credentialId);
    expect(
      await store.completeAuthentication({ ...auth, verify: reject }),
    ).toEqual({ status: 'invalid' });
    expect(await store.completeAuthentication(auth)).toEqual({
      status: 'invalid',
    });
    expect(auth.verify).not.toHaveBeenCalled();
    expect(await authenticate(auth.sessionTokenHash)).toBeNull();
    expect((await store.list(owner.id))[0]?.counter).toBe(0);
  });

  it('scopes registration challenges and credential mutations to their owning account', async () => {
    const owner = await account(),
      foreign = await account();
    const input = await registration(owner.id);
    expect(
      await store.completeRegistration({
        ...input,
        accountId: foreign.id,
        sessionTokenHash: (await registration(foreign.id)).sessionTokenHash,
      }),
    ).toEqual({ status: 'invalid' });
    expect(input.verify).not.toHaveBeenCalled();
    const result = await store.completeRegistration(input);
    if (result.status !== 'registered')
      throw new Error('Owner challenge was consumed');
    const id = result.passkey.id;
    expect(await store.rename(foreign.id, id, 'Stolen', now)).toBe(false);
    expect(await store.remove(foreign.id, id, now)).toBe(false);
    expect(await store.list(foreign.id)).toEqual([]);
    expect(await store.listDescriptors(foreign.id)).toEqual([]);
    const duplicate = await registration(
      foreign.id,
      result.passkey.credentialId,
    );
    expect(await store.completeRegistration(duplicate)).toEqual({
      status: 'invalid',
    });
    expect(await store.rename(owner.id, id, 'Renamed', now)).toBe(true);
    expect(await store.list(owner.id)).toMatchObject([{ id, name: 'Renamed' }]);
    expect(await store.listDescriptors(owner.id)).toEqual([
      {
        id: result.passkey.credentialId,
        transports: ['internal'],
      },
    ]);
    expect(await store.remove(owner.id, id, now)).toBe(true);
    const auth = await authentication(result.passkey.credentialId);
    expect(await store.completeAuthentication(auth)).toEqual({
      status: 'invalid',
    });
    expect(auth.verify).not.toHaveBeenCalled();
  });

  it('serializes authentication replay to one session and persists counter and last use', async () => {
    const owner = await account();
    const passkey = await registered(owner.id);
    const input = await authentication(passkey.credentialId);
    const results = await Promise.all([
      store.completeAuthentication(input),
      store.completeAuthentication({ ...input, sessionTokenHash: hash() }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([
      'authenticated',
      'invalid',
    ]);
    expect(input.verify).toHaveBeenCalledExactlyOnceWith(
      passkey,
      input.expected,
    );
    expect(
      results.find((result) => result.status === 'authenticated'),
    ).toMatchObject({ accountId: owner.id });
    expect(await sessions().listActive(owner.id, () => now)).toHaveLength(1);
    expect(await store.list(owner.id)).toMatchObject([
      { counter: 1, lastUsedAt: now },
    ]);
    expect(await store.completeAuthentication(input)).toEqual({
      status: 'invalid',
    });
    const clone = await authentication(passkey.credentialId, 1);
    expect(await store.completeAuthentication(clone)).toEqual({
      status: 'invalid',
    });
    expect(await authenticate(clone.sessionTokenHash)).toBeNull();
  });

  it('rejects expired authentication and challenge-purpose substitution without minting sessions', async () => {
    const owner = await account();
    const passkey = await registered(owner.id);
    const auth = await authentication(passkey.credentialId);
    expect(
      await store.completeAuthentication({
        ...auth,
        now: () =>
          new Date(now.getTime() + staffPasskeyPolicy.challengeTimeoutMs),
      }),
    ).toEqual({ status: 'invalid' });
    expect(auth.verify).not.toHaveBeenCalled();
    const reg = await registration(owner.id);
    const freshAuth = await authentication(passkey.credentialId);
    expect(
      await store.completeAuthentication({
        ...freshAuth,
        tokenHash: reg.tokenHash,
      }),
    ).toEqual({ status: 'invalid' });
    expect(
      await store.completeRegistration({
        ...reg,
        tokenHash: freshAuth.tokenHash,
      }),
    ).toEqual({ status: 'invalid' });
    expect(freshAuth.verify).not.toHaveBeenCalled();
    expect(reg.verify).not.toHaveBeenCalled();
    expect((await store.completeRegistration(reg)).status).toBe('registered');
    expect((await store.completeAuthentication(freshAuth)).status).toBe(
      'authenticated',
    );
  });

  it('keeps device revocation account-scoped and revokes other devices without revoking the current one', async () => {
    const owner = await account(),
      foreign = await account();
    const passkey = await registered(owner.id);
    const auth = await authentication(passkey.credentialId);
    const result = await store.completeAuthentication(auth);
    if (result.status !== 'authenticated')
      throw new Error('Authentication failed');
    const otherHash = hash(),
      foreignHash = hash();
    const other = await sessions().create({
      accountId: owner.id,
      tokenHash: otherHash,
      now,
    });
    await sessions().create({
      accountId: foreign.id,
      tokenHash: foreignHash,
      now,
    });
    await sessions().revoke(foreign.id, result.sessionId, now);
    expect((await authenticate(auth.sessionTokenHash))?.id).toBe(owner.id);
    await sessions().revokeOthers(owner.id, result.sessionId, now);
    expect(await authenticate(otherHash)).toBeNull();
    expect((await authenticate(auth.sessionTokenHash))?.id).toBe(owner.id);
    expect((await authenticate(foreignHash))?.id).toBe(foreign.id);
    expect(other).not.toBeNull();
    await sessions().revoke(owner.id, result.sessionId, now);
    expect(await authenticate(auth.sessionTokenHash)).toBeNull();
  });

  it('cannot authenticate or register credentials for a disabled account', async () => {
    const owner = await account();
    const passkey = await registered(owner.id);
    const reg = await registration(owner.id);
    const auth = await authentication(passkey.credentialId);
    await createStaffAccountRepository(drizzle(pool)).disable(owner.id, now);
    expect(await store.completeRegistration(reg)).toEqual({
      status: 'invalid',
    });
    expect(await store.completeAuthentication(auth)).toEqual({
      status: 'invalid',
    });
    expect(reg.verify).not.toHaveBeenCalled();
    expect(auth.verify).not.toHaveBeenCalled();
    expect(await authenticate(auth.sessionTokenHash)).toBeNull();
    expect(
      await store.createRegistrationChallenge({
        accountId: owner.id,
        sessionTokenHash: reg.sessionTokenHash,
        tokenHash: hash(),
        challenge: challenge(),
        now,
      }),
    ).toBe(false);
  });
  it('stores the full unsigned WebAuthn counter range', async () => {
    const owner = await account();
    const input = await registration(owner.id);
    input.verify.mockResolvedValueOnce({
      verified: true,
      credential: {
        id: challenge(),
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 4_294_967_294,
        transports: ['internal'],
      },
      deviceType: 'multiDevice',
      backedUp: true,
    });
    const result = await store.completeRegistration(input);
    expect(result.status).toBe('registered');
    expect((await store.list(owner.id))[0]?.counter).toBe(4_294_967_294);
  });
  it('limits attempts across distinct credentials of the same account', async () => {
    const owner = await account();
    const keys = [await registered(owner.id), await registered(owner.id)];
    for (let attempt = 0; attempt < 10; attempt++) {
      const input = await authentication(keys[attempt % 2]!.credentialId);
      input.verify.mockResolvedValueOnce({ verified: false, newCounter: 1 });
      expect(await store.completeAuthentication(input)).toEqual({
        status: 'invalid',
      });
      expect(input.verify).toHaveBeenCalledOnce();
    }
    const next = await authentication(keys[0]!.credentialId);
    expect(await store.completeAuthentication(next)).toEqual({
      status: 'invalid',
    });
    expect(next.verify).not.toHaveBeenCalled();
    expect(await sessions().listActive(owner.id, () => now)).toEqual([]);
  });
  it('requires recent sign-in for options and completion despite recent activity', async () => {
    const owner = await account();
    const reg = await registration(owner.id);
    await pool.query(
      'update staff_session set created_at=$1, authenticated_at=$1, last_seen_at=$2 where token_hash=$3',
      [
        new Date(
          now.getTime() - staffPasskeyPolicy.registrationFreshnessMs - 1,
        ),
        now,
        reg.sessionTokenHash,
      ],
    );
    expect(
      await store.createRegistrationChallenge({
        accountId: owner.id,
        sessionTokenHash: reg.sessionTokenHash,
        tokenHash: hash(),
        challenge: challenge(),
        now,
      }),
    ).toBe('reauthentication_required');
    expect(await store.completeRegistration(reg)).toEqual({
      status: 'reauthentication_required',
    });
    // Another real sign-in for the same account cannot refresh this older session.
    await registration(owner.id);
    expect(await store.completeRegistration(reg)).toEqual({
      status: 'reauthentication_required',
    });
    expect(
      await store.createRegistrationChallenge({
        accountId: owner.id,
        sessionTokenHash: reg.sessionTokenHash,
        tokenHash: hash(),
        challenge: challenge(),
        now,
      }),
    ).toBe('reauthentication_required');
    expect(reg.verify).not.toHaveBeenCalled();
    expect(await store.list(owner.id)).toEqual([]);
  });

  it('rejects foreign, missing, and future sessions at both enrollment boundaries', async () => {
    const owner = await account(),
      foreign = await account();
    const reg = await registration(owner.id);
    const foreignReg = await registration(foreign.id);
    const future = hash();
    await createStaffSessionRepository(drizzle(pool)).create({
      accountId: owner.id,
      tokenHash: future,
      now: new Date(now.getTime() + 1),
    });
    for (const sessionTokenHash of [
      foreignReg.sessionTokenHash,
      hash(),
      '',
      future,
    ]) {
      expect(
        await store.createRegistrationChallenge({
          accountId: owner.id,
          sessionTokenHash,
          tokenHash: hash(),
          challenge: challenge(),
          now,
        }),
      ).toBe('reauthentication_required');
      expect(
        await store.completeRegistration({ ...reg, sessionTokenHash }),
      ).toEqual({ status: 'reauthentication_required' });
    }
    expect(reg.verify).not.toHaveBeenCalled();
  });

  it('binds a registration challenge to the concrete fresh session', async () => {
    const owner = await account();
    const reg = await registration(owner.id);
    const other = await registration(owner.id);
    expect(
      await store.completeRegistration({
        ...reg,
        sessionTokenHash: other.sessionTokenHash,
      }),
    ).toEqual({ status: 'invalid' });
    expect(reg.verify).not.toHaveBeenCalled();
    expect((await store.completeRegistration(reg)).status).toBe('registered');
  });

  it('rejects step-up expiring while the challenge remains live', async () => {
    const owner = await account();
    const reg = await registration(owner.id);
    await pool.query(
      'update staff_session set created_at=$1, authenticated_at=$1 where token_hash=$2',
      [new Date(now.getTime() - 60_000), reg.sessionTokenHash],
    );
    expect(
      await store.completeRegistration({
        ...reg,
        now: () =>
          new Date(
            now.getTime() +
              staffPasskeyPolicy.registrationFreshnessMs -
              60_000 +
              1,
          ),
      }),
    ).toEqual({ status: 'reauthentication_required' });
    expect(reg.verify).not.toHaveBeenCalled();
  });

  it('rejects revocation between options and completion', async () => {
    const owner = await account();
    const reg = await registration(owner.id);
    await createStaffSessionRepository(drizzle(pool)).revokeToken(
      reg.sessionTokenHash,
      now,
    );
    expect(await store.completeRegistration(reg)).toEqual({
      status: 'reauthentication_required',
    });
    expect(reg.verify).not.toHaveBeenCalled();
    expect(await store.list(owner.id)).toEqual([]);
  });

  it('rejects a session at the exact five-minute boundary', async () => {
    const owner = await account();
    const reg = await registration(owner.id);
    await pool.query(
      'update staff_session set created_at=$1, authenticated_at=$1 where token_hash=$2',
      [
        new Date(now.getTime() - staffPasskeyPolicy.registrationFreshnessMs),
        reg.sessionTokenHash,
      ],
    );
    expect((await store.completeRegistration(reg)).status).toBe(
      'reauthentication_required',
    );
    expect(reg.verify).not.toHaveBeenCalled();
  });
});
