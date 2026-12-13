import type { StaffAccount } from './auth.js';

export const staffPasskeyPolicy = Object.freeze({
  challengeTimeoutMs: 5 * 60 * 1000,
  maxNameLength: 100,
  maxPerAccount: 20,
});

export type StaffPasskeyDeviceType = 'singleDevice' | 'multiDevice';

export interface StaffPasskey {
  readonly id: string;
  readonly accountId: string;
  readonly credentialId: string;
  readonly publicKey: string;
  readonly counter: number;
  readonly transports: readonly string[];
  readonly name: string;
  readonly deviceType: StaffPasskeyDeviceType;
  readonly backedUp: boolean;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
}

export interface StaffCredentialDescriptor {
  readonly id: string;
  readonly transports?: readonly string[];
}

export interface StaffRegistrationResponse {
  readonly id: string;
  readonly rawId: string;
  readonly type: 'public-key';
  readonly clientExtensionResults: Record<string, unknown>;
  readonly response: {
    readonly clientDataJSON: string;
    readonly attestationObject: string;
    readonly transports?: readonly string[];
  };
}

export interface StaffAuthenticationResponse {
  readonly id: string;
  readonly rawId: string;
  readonly type: 'public-key';
  readonly clientExtensionResults: Record<string, unknown>;
  readonly response: {
    readonly clientDataJSON: string;
    readonly authenticatorData: string;
    readonly signature: string;
    readonly userHandle?: string;
  };
}

export interface StaffVerifiedRegistration {
  readonly verified: boolean;
  readonly credential?: {
    readonly id: string;
    readonly publicKey: Uint8Array;
    readonly counter: number;
    readonly transports?: readonly string[];
  };
  readonly deviceType?: StaffPasskeyDeviceType;
  readonly backedUp?: boolean;
}

export interface StaffCreationOptions {
  readonly challenge: string;
  readonly rp: { readonly id: string; readonly name: string };
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly displayName: string;
  };
  readonly timeout?: number;
}

export interface StaffRequestOptions {
  readonly challenge: string;
  readonly rpId?: string;
  readonly timeout?: number;
  readonly userVerification?: string;
}

export interface StaffPasskeyCrypto {
  registrationOptions(input: {
    rpID: string;
    userID: Uint8Array;
    userName: string;
    userDisplayName: string;
    challenge: string;
    excludeCredentials: readonly StaffCredentialDescriptor[];
  }): Promise<StaffCreationOptions>;
  verifyRegistration(input: {
    response: StaffRegistrationResponse;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
  }): Promise<StaffVerifiedRegistration>;
  authenticationOptions(input: {
    rpID: string;
    challenge: string;
  }): Promise<StaffRequestOptions>;
  verifyAuthentication(input: {
    response: StaffAuthenticationResponse;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    credential: {
      id: string;
      publicKey: Uint8Array;
      counter: number;
      transports?: string[];
    };
  }): Promise<{ verified: boolean; newCounter?: number }>;
}

export interface StaffPasskeyRegistration {
  readonly account: Pick<StaffAccount, 'id' | 'email' | 'displayName'>;
  readonly options: StaffCreationOptions;
}

export interface StaffPasskeyStore {
  list(accountId: string): Promise<StaffPasskey[]>;
  listDescriptors(
    accountId: string,
  ): Promise<Array<{ id: string; transports: string[] }>>;
  createRegistrationChallenge(input: {
    accountId: string;
    tokenHash: string;
    challenge: string;
    now: Date;
  }): Promise<boolean>;
  createAuthenticationChallenge(input: {
    tokenHash: string;
    challenge: string;
    now: Date;
  }): Promise<void>;
  completeRegistration(input: {
    accountId: string;
    tokenHash: string;
    name: string;
    now: () => Date;
    verify: (expectedChallenge: string) => Promise<StaffVerifiedRegistration>;
  }): Promise<
    { status: 'registered'; passkey: StaffPasskey } | { status: 'invalid' }
  >;
  completeAuthentication(input: {
    tokenHash: string;
    credentialId: string;
    sessionTokenHash: string;
    userAgent?: string | null;
    now: () => Date;
    verify: (
      passkey: StaffPasskey,
      expectedChallenge: string,
    ) => Promise<{ verified: boolean; newCounter?: number }>;
  }): Promise<
    | { status: 'authenticated'; accountId: string; sessionId: string }
    | { status: 'invalid' }
  >;
  rename(
    accountId: string,
    id: string,
    name: string,
    now: Date,
  ): Promise<boolean>;
  remove(accountId: string, id: string, now: Date): Promise<boolean>;
}

export type StaffPasskeyService = ReturnType<typeof createStaffPasskeyService>;

function hasControlCharacters(value: string): boolean {
  return [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

/** Trims a user-supplied device name; empty or oversized labels are rejected. */
export function normalizePasskeyName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  if (
    !name ||
    name.length > staffPasskeyPolicy.maxNameLength ||
    hasControlCharacters(name)
  )
    return null;
  return name;
}

export function isValidPasskeyChallengeToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** Domain orchestration; HTTP cookies, rate limits and WebAuthn primitives stay outside. */
export function createStaffPasskeyService(input: {
  store: StaffPasskeyStore;
  crypto: StaffPasskeyCrypto;
  rpID: string;
  origin: string;
  issueToken: () => string;
  digestToken: (token: string) => string;
  now: () => Date;
}) {
  const challenge = () => {
    const token = input.issueToken();
    if (!isValidPasskeyChallengeToken(token))
      throw new Error('Invalid passkey challenge token');
    return { token, tokenHash: input.digestToken(token) };
  };
  return {
    async registrationOptions(
      account: Pick<StaffAccount, 'id' | 'email' | 'displayName'>,
    ) {
      const existing = await input.store.listDescriptors(account.id);
      if (existing.length >= staffPasskeyPolicy.maxPerAccount) return null;
      const secret = challenge();
      const options = await input.crypto.registrationOptions({
        rpID: input.rpID,
        userID: new TextEncoder().encode(account.id),
        userName: account.email,
        userDisplayName: account.displayName || account.email,
        challenge: '',
        excludeCredentials: existing,
      });
      const stored = await input.store.createRegistrationChallenge({
        accountId: account.id,
        tokenHash: secret.tokenHash,
        challenge: options.challenge,
        now: input.now(),
      });
      if (!stored) return null;
      return { options, challengeToken: secret.token };
    },
    async verifyRegistration(request: {
      account: Pick<StaffAccount, 'id' | 'email' | 'displayName'>;
      challengeToken: unknown;
      response: StaffRegistrationResponse;
      name: unknown;
    }) {
      const name = normalizePasskeyName(request.name);
      if (!name || !isValidPasskeyChallengeToken(request.challengeToken))
        return { status: 'invalid' as const };
      return input.store.completeRegistration({
        accountId: request.account.id,
        tokenHash: input.digestToken(request.challengeToken),
        name,
        now: input.now,
        verify: async (expectedChallenge) => {
          try {
            const result = await input.crypto.verifyRegistration({
              response: request.response,
              expectedChallenge,
              expectedOrigin: input.origin,
              expectedRPID: input.rpID,
            });
            if (
              !result.verified ||
              result.credential?.id !== request.response.id
            )
              return { verified: false };
            return result;
          } catch {
            return { verified: false };
          }
        },
      });
    },
    async authenticationOptions() {
      const secret = challenge();
      const options = await input.crypto.authenticationOptions({
        rpID: input.rpID,
        challenge: '',
      });
      await input.store.createAuthenticationChallenge({
        tokenHash: secret.tokenHash,
        challenge: options.challenge,
        now: input.now(),
      });
      return { options, challengeToken: secret.token };
    },
    async verifyAuthentication(request: {
      challengeToken: unknown;
      response: StaffAuthenticationResponse;
      sessionTokenHash: string;
      userAgent?: string | null;
    }) {
      if (
        !isValidPasskeyChallengeToken(request.challengeToken) ||
        !/^[A-Za-z0-9_-]{1,1024}$/.test(request.response?.id ?? '')
      )
        return { status: 'invalid' as const };
      return input.store.completeAuthentication({
        tokenHash: input.digestToken(request.challengeToken),
        credentialId: request.response.id,
        sessionTokenHash: request.sessionTokenHash,
        ...(request.userAgent ? { userAgent: request.userAgent } : {}),
        now: input.now,
        verify: async (passkey, expectedChallenge) => {
          try {
            return await input.crypto.verifyAuthentication({
              response: request.response,
              expectedChallenge,
              expectedOrigin: input.origin,
              expectedRPID: input.rpID,
              credential: {
                id: passkey.credentialId,
                publicKey: Uint8Array.from(
                  Buffer.from(passkey.publicKey, 'base64url'),
                ),
                counter: passkey.counter,
                transports: [...passkey.transports],
              },
            });
          } catch {
            return { verified: false };
          }
        },
      });
    },
  };
}
