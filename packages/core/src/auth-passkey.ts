import type { StaffAccount } from './auth.js';

export const staffPasskeyPolicy = Object.freeze({
  challengeTimeoutMs: 5 * 60 * 1000,
  registrationFreshnessMs: 5 * 60 * 1000,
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
    sessionTokenHash: string;
    tokenHash: string;
    challenge: string;
    now: Date;
  }): Promise<boolean | 'reauthentication_required'>;
  createAuthenticationChallenge(input: {
    stepUp?: { accountId: string; sessionTokenHash: string };
    tokenHash: string;
    challenge: string;
    now: Date;
  }): Promise<void>;
  completeRegistration(input: {
    accountId: string;
    sessionTokenHash: string;
    tokenHash: string;
    name: string;
    now: () => Date;
    verify: (expectedChallenge: string) => Promise<StaffVerifiedRegistration>;
  }): Promise<
    | { status: 'registered'; passkey: StaffPasskey }
    | { status: 'invalid' | 'reauthentication_required' }
  >;
  completeAuthentication(input: {
    stepUp?: { accountId: string };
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

export {
  normalizePasskeyName,
  isValidPasskeyChallengeToken,
} from './auth-passkey-validation.js';
import { createStaffPasskeyService } from './auth-passkey-service.js';
export { createStaffPasskeyService } from './auth-passkey-service.js';
