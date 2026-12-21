import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createStaffPasskeyService,
  staffPasskeyPolicy,
  type StaffPasskey,
  type StaffPasskeyStore,
} from '@nennbox/core';
import { createStaffWebAuthnCrypto } from './staff-webauthn.js';
import { createVirtualPasskey } from './staff-webauthn.test-support.js';
import { digestStaffToken } from './staff-auth.js';

const origin = 'https://nennbox.example.test';
const rpID = 'nennbox.example.test';
const account = {
  id: '20000000-0000-4000-8000-000000000001',
  email: 'anna@example.test',
  displayName: 'Anna',
};

function memoryStore() {
  const passkeys: StaffPasskey[] = [];
  const challenges = new Map<
    string,
    {
      accountId: string | null;
      purpose: 'register' | 'authenticate';
      challenge: string;
      expiresAt: number;
      consumed: boolean;
    }
  >();
  let now = new Date('2026-12-13T10:00:00Z');
  const store: StaffPasskeyStore = {
    async list(accountId) {
      return passkeys.filter((row) => row.accountId === accountId);
    },
    async listDescriptors(accountId) {
      return passkeys
        .filter((row) => row.accountId === accountId)
        .map((row) => ({
          id: row.credentialId,
          transports: [...row.transports],
        }));
    },
    async createRegistrationChallenge(input) {
      if (challenges.has(input.tokenHash)) return false;
      challenges.set(input.tokenHash, {
        accountId: input.accountId,
        purpose: 'register',
        challenge: input.challenge,
        expiresAt: input.now.getTime() + staffPasskeyPolicy.challengeTimeoutMs,
        consumed: false,
      });
      return true;
    },
    async createAuthenticationChallenge(input) {
      challenges.set(input.tokenHash, {
        accountId: input.stepUp?.accountId ?? null,
        purpose: 'authenticate',
        challenge: input.challenge,
        expiresAt: input.now.getTime() + staffPasskeyPolicy.challengeTimeoutMs,
        consumed: false,
      });
    },
    async completeRegistration(input) {
      const entry = challenges.get(input.tokenHash);
      if (
        !entry ||
        entry.consumed ||
        entry.purpose !== 'register' ||
        entry.accountId !== input.accountId ||
        entry.expiresAt <= now.getTime()
      )
        return { status: 'invalid' };
      entry.consumed = true;
      const verified = await input.verify(entry.challenge);
      if (!verified.verified || !verified.credential || !verified.deviceType)
        return { status: 'invalid' };
      if (passkeys.some((row) => row.credentialId === verified.credential!.id))
        return { status: 'invalid' };
      const passkey: StaffPasskey = {
        id: `pk-${passkeys.length + 1}`,
        accountId: input.accountId,
        credentialId: verified.credential.id,
        publicKey: Buffer.from(verified.credential.publicKey).toString(
          'base64url',
        ),
        counter: verified.credential.counter,
        transports: verified.credential.transports ?? [],
        name: input.name,
        deviceType: verified.deviceType,
        backedUp: verified.backedUp ?? false,
        createdAt: now,
        lastUsedAt: null,
      };
      passkeys.push(passkey);
      return { status: 'registered', passkey };
    },
    async completeAuthentication(input) {
      const entry = challenges.get(input.tokenHash);
      if (
        !entry ||
        entry.consumed ||
        entry.purpose !== 'authenticate' ||
        entry.accountId !== (input.stepUp?.accountId ?? null) ||
        entry.expiresAt <= now.getTime()
      )
        return { status: 'invalid' };
      entry.consumed = true;
      const passkey = passkeys.find(
        (row) => row.credentialId === input.credentialId,
      );
      if (!passkey) return { status: 'invalid' };
      if (input.stepUp && passkey.accountId !== input.stepUp.accountId)
        return { status: 'invalid' };
      const verified = await input.verify(passkey, entry.challenge);
      const counter = verified.newCounter;
      if (
        !verified.verified ||
        counter === undefined ||
        ((passkey.counter > 0 || counter > 0) && counter <= passkey.counter)
      )
        return { status: 'invalid' };
      passkeys[passkeys.indexOf(passkey)] = {
        ...passkey,
        counter,
        lastUsedAt: now,
      };
      return {
        status: 'authenticated',
        accountId: passkey.accountId,
        sessionId: 'session-1',
      };
    },
    async rename(accountId, id, name) {
      const row = passkeys.find(
        (p) => p.accountId === accountId && p.id === id,
      );
      if (!row) return false;
      passkeys[passkeys.indexOf(row)] = { ...row, name };
      return true;
    },
    async remove(accountId, id) {
      const row = passkeys.find(
        (p) => p.accountId === accountId && p.id === id,
      );
      if (!row) return false;
      passkeys.splice(passkeys.indexOf(row), 1);
      return true;
    },
  };
  return {
    store,
    passkeys,
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

function setup() {
  const memory = memoryStore();
  const service = createStaffPasskeyService({
    store: memory.store,
    crypto: createStaffWebAuthnCrypto(),
    rpID,
    origin,
    issueToken: () => randomBytes(32).toString('base64url'),
    digestToken: digestStaffToken,
    now: () => new Date('2026-12-13T10:00:00Z'),
  });
  return { service, memory };
}

async function registrationOptions(
  service: ReturnType<typeof createStaffPasskeyService>,
) {
  const result = await service.registrationOptions(account, 'b'.repeat(64));
  if (result && 'status' in result)
    throw new Error('Fresh fixture session rejected');
  return result;
}

describe('staff WebAuthn verification (@simplewebauthn/server)', () => {
  it('domain-separates real passkey step-up from sign-in and other sessions', async () => {
    const { service } = setup();
    const authenticator = createVirtualPasskey(origin, rpID);
    const reg = await registrationOptions(service);
    expect(
      (
        await service.verifyRegistration({
          sessionTokenHash: 'b'.repeat(64),
          account,
          challengeToken: reg!.challengeToken,
          response: authenticator.register(reg!.options.challenge),
          name: 'Existing',
        })
      ).status,
    ).toBe('registered');
    const sessionTokenHash = 'a'.repeat(64);
    const auth = await service.authenticationOptions({
      accountId: account.id,
      sessionTokenHash,
    });
    const proof = {
      challengeToken: auth.challengeToken,
      response: authenticator.authenticate(auth.options.challenge),
      sessionTokenHash,
    };
    expect((await service.verifyAuthentication(proof)).status).toBe('invalid');
    expect(
      (
        await service.verifyAuthentication({
          ...proof,
          sessionTokenHash: 'c'.repeat(64),
          stepUp: { accountId: account.id },
        })
      ).status,
    ).toBe('invalid');
    expect(
      (
        await service.verifyAuthentication({
          ...proof,
          stepUp: { accountId: account.id },
        })
      ).status,
    ).toBe('authenticated');
    expect(
      (
        await service.verifyAuthentication({
          ...proof,
          stepUp: { accountId: account.id },
        })
      ).status,
    ).toBe('invalid');
  });
  it('issues unpredictable distinct server-side challenges', async () => {
    const { service } = setup();
    const first = await registrationOptions(service);
    const second = await registrationOptions(service);
    expect(first!.options.challenge.length).toBeGreaterThanOrEqual(32);
    expect(first!.options.challenge).not.toBe(second!.options.challenge);
    const auth = await service.authenticationOptions();
    expect(auth.options.challenge.length).toBeGreaterThanOrEqual(32);
    expect(auth.options.challenge).not.toBe(first!.options.challenge);
  });

  it('registers and authenticates a real ES256 passkey', async () => {
    const { service } = setup();
    const authenticator = createVirtualPasskey(origin, rpID);
    const reg = await registrationOptions(service);
    expect(reg?.options.rp.id).toBe(rpID);
    const registered = await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: authenticator.register(reg!.options.challenge),
      name: '  Mein   iPhone ',
    });
    expect(registered.status).toBe('registered');
    if (registered.status === 'registered')
      expect(registered.passkey.name).toBe('Mein iPhone');

    const auth = await service.authenticationOptions();
    expect(auth.options.rpId).toBe(rpID);
    const verified = await service.verifyAuthentication({
      challengeToken: auth.challengeToken,
      response: authenticator.authenticate(auth.options.challenge),
      sessionTokenHash: 'a'.repeat(64),
    });
    expect(verified).toEqual({
      status: 'authenticated',
      accountId: account.id,
      sessionId: 'session-1',
    });
  });

  it('rejects wrong origin on registration and authentication', async () => {
    const { service } = setup();
    const authenticator = createVirtualPasskey(origin, rpID);
    const reg = await registrationOptions(service);
    const badReg = await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: authenticator.register(reg!.options.challenge, {
        origin: 'https://evil.example.test',
      }),
      name: 'Key',
    });
    expect(badReg.status).toBe('invalid');

    const goodReg = await registrationOptions(service);
    await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: goodReg!.challengeToken,
      response: authenticator.register(goodReg!.options.challenge),
      name: 'Key',
    });
    const auth = await service.authenticationOptions();
    const badAuth = await service.verifyAuthentication({
      challengeToken: auth.challengeToken,
      response: authenticator.authenticate(auth.options.challenge, {
        origin: 'https://other-tenant.example.test',
      }),
      sessionTokenHash: 'b'.repeat(64),
    });
    expect(badAuth.status).toBe('invalid');
  });

  it('rejects a wrong challenge and burns a challenge after one attempt', async () => {
    const { service } = setup();
    const authenticator = createVirtualPasskey(origin, rpID);
    const reg = await registrationOptions(service);
    const wrong = await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: authenticator.register('A'.repeat(43)),
      name: 'Key',
    });
    expect(wrong.status).toBe('invalid');
    // Even the genuine response can no longer use the consumed challenge.
    const replayed = await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: authenticator.register(reg!.options.challenge),
      name: 'Key',
    });
    expect(replayed.status).toBe('invalid');

    const reg2 = await registrationOptions(service);
    await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg2!.challengeToken,
      response: authenticator.register(reg2!.options.challenge),
      name: 'Key',
    });
    const auth = await service.authenticationOptions();
    const first = await service.verifyAuthentication({
      challengeToken: auth.challengeToken,
      response: authenticator.authenticate(auth.options.challenge),
      sessionTokenHash: 'c'.repeat(64),
    });
    expect(first.status).toBe('authenticated');
    const second = await service.verifyAuthentication({
      challengeToken: auth.challengeToken,
      response: authenticator.authenticate(auth.options.challenge, {
        counter: 3,
      }),
      sessionTokenHash: 'd'.repeat(64),
    });
    expect(second.status).toBe('invalid');
  });

  it('rejects a foreign RP ID (tenant domain) and tampered signatures', async () => {
    const { service } = setup();
    const foreign = createVirtualPasskey(
      'https://tenant-b.example.test',
      'tenant-b.example.test',
    );
    const reg = await registrationOptions(service);
    const crossTenant = await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: foreign.register(reg!.options.challenge),
      name: 'Foreign',
    });
    expect(crossTenant.status).toBe('invalid');

    const local = createVirtualPasskey(origin, rpID);
    const reg2 = await registrationOptions(service);
    await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg2!.challengeToken,
      response: local.register(reg2!.options.challenge),
      name: 'Local',
    });
    const auth = await service.authenticationOptions();
    const wrongRp = await service.verifyAuthentication({
      challengeToken: auth.challengeToken,
      response: local.authenticate(auth.options.challenge, {
        rpID: 'tenant-b.example.test',
      }),
      sessionTokenHash: 'e'.repeat(64),
    });
    expect(wrongRp.status).toBe('invalid');
    const auth2 = await service.authenticationOptions();
    const tampered = await service.verifyAuthentication({
      challengeToken: auth2.challengeToken,
      response: local.authenticate(auth2.options.challenge, { tamper: true }),
      sessionTokenHash: 'f'.repeat(64),
    });
    expect(tampered.status).toBe('invalid');
  });

  it('rejects counter rollback, expired challenges and missing user verification', async () => {
    const { service, memory } = setup();
    const authenticator = createVirtualPasskey(origin, rpID);
    const reg = await registrationOptions(service);
    await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: authenticator.register(reg!.options.challenge),
      name: 'Key',
    });
    const a1 = await service.authenticationOptions();
    await service.verifyAuthentication({
      challengeToken: a1.challengeToken,
      response: authenticator.authenticate(a1.options.challenge, {
        counter: 5,
      }),
      sessionTokenHash: '1'.repeat(64),
    });
    const a2 = await service.authenticationOptions();
    const rollback = await service.verifyAuthentication({
      challengeToken: a2.challengeToken,
      response: authenticator.authenticate(a2.options.challenge, {
        counter: 4,
      }),
      sessionTokenHash: '2'.repeat(64),
    });
    expect(rollback.status).toBe('invalid');

    const a3 = await service.authenticationOptions();
    const noUv = await service.verifyAuthentication({
      challengeToken: a3.challengeToken,
      response: authenticator.authenticate(a3.options.challenge, {
        counter: 6,
        flags: 0x01,
      }),
      sessionTokenHash: '3'.repeat(64),
    });
    expect(noUv.status).toBe('invalid');

    const a4 = await service.authenticationOptions();
    memory.advance(staffPasskeyPolicy.challengeTimeoutMs);
    const expired = await service.verifyAuthentication({
      challengeToken: a4.challengeToken,
      response: authenticator.authenticate(a4.options.challenge, {
        counter: 7,
      }),
      sessionTokenHash: '4'.repeat(64),
    });
    expect(expired.status).toBe('invalid');
  });

  it('scopes passkey rename and removal to the owning account (tenant isolation)', async () => {
    const { service, memory } = setup();
    const authenticator = createVirtualPasskey(origin, rpID);
    const reg = await registrationOptions(service);
    const created = await service.verifyRegistration({
      sessionTokenHash: 'b'.repeat(64),
      account,
      challengeToken: reg!.challengeToken,
      response: authenticator.register(reg!.options.challenge),
      name: 'Anna Key',
    });
    if (created.status !== 'registered') throw new Error('setup failed');
    const otherAccount = '20000000-0000-4000-8000-000000000002';
    expect(
      await memory.store.rename(
        otherAccount,
        created.passkey.id,
        'Stolen',
        new Date(),
      ),
    ).toBe(false);
    expect(
      await memory.store.remove(otherAccount, created.passkey.id, new Date()),
    ).toBe(false);
    expect(memory.passkeys[0]?.name).toBe('Anna Key');
    expect(
      await memory.store.rename(
        account.id,
        created.passkey.id,
        'MacBook',
        new Date(),
      ),
    ).toBe(true);
  });
});
