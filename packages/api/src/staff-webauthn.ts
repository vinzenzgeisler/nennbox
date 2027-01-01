import { randomBytes } from 'node:crypto';
import {
  createStaffPasskeyRepository,
  type Database,
} from '@nennbox/adapter-postgres';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {
  createStaffPasskeyService,
  type StaffSessionPolicy,
  type StaffPasskeyCrypto,
  type StaffCreationOptions,
  type StaffRequestOptions,
} from '@nennbox/core';
import { digestStaffToken } from './staff-auth.js';

const timeout = 5 * 60 * 1000;

export function createStaffPasskeys(
  db: Database,
  canonicalOrigin: string,
  now: () => Date,
  policy?: () => Promise<StaffSessionPolicy>,
) {
  const store = createStaffPasskeyRepository(db, policy);
  return {
    store,
    service: createStaffPasskeyService({
      store,
      crypto: createStaffWebAuthnCrypto(),
      rpID: new URL(canonicalOrigin).hostname,
      origin: canonicalOrigin,
      issueToken: () => randomBytes(32).toString('base64url'),
      digestToken: digestStaffToken,
      now,
    }),
  };
}

/** Server-side WebAuthn primitive backed by @simplewebauthn/server. */
export function createStaffWebAuthnCrypto(): StaffPasskeyCrypto {
  return {
    async registrationOptions(input) {
      const options = await generateRegistrationOptions({
        rpName: 'NENNBOX',
        rpID: input.rpID,
        userID: Uint8Array.from(input.userID),
        userName: input.userName,
        userDisplayName: input.userDisplayName,
        challenge: input.challenge,
        timeout,
        attestationType: 'none',
        excludeCredentials: input.excludeCredentials.map((credential) => ({
          id: credential.id,
          ...(credential.transports
            ? { transports: [...credential.transports] }
            : {}),
        })),
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
      });
      return options as StaffCreationOptions;
    },
    async verifyRegistration(input) {
      const result = await verifyRegistrationResponse({
        response: input.response as unknown as RegistrationResponseJSON,
        expectedChallenge: input.expectedChallenge,
        expectedOrigin: input.expectedOrigin,
        expectedRPID: input.expectedRPID,
        requireUserPresence: true,
        requireUserVerification: true,
      });
      if (!result.verified) return { verified: false };
      const { credential, credentialDeviceType, credentialBackedUp } =
        result.registrationInfo;
      return {
        verified: true,
        credential: {
          id: credential.id,
          publicKey: credential.publicKey,
          counter: credential.counter,
          ...(credential.transports
            ? { transports: credential.transports }
            : {}),
        },
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
      };
    },
    async authenticationOptions(input) {
      const options = await generateAuthenticationOptions({
        rpID: input.rpID,
        challenge: input.challenge,
        timeout,
        userVerification: 'required',
      });
      return options as StaffRequestOptions;
    },
    async verifyAuthentication(input) {
      const result = await verifyAuthenticationResponse({
        response: input.response as unknown as AuthenticationResponseJSON,
        expectedChallenge: input.expectedChallenge,
        expectedOrigin: input.expectedOrigin,
        expectedRPID: input.expectedRPID,
        credential: {
          id: input.credential.id,
          publicKey: Uint8Array.from(input.credential.publicKey),
          counter: input.credential.counter,
          ...(input.credential.transports
            ? { transports: [...input.credential.transports] }
            : {}),
        },
        requireUserVerification: true,
      });
      return {
        verified: result.verified,
        newCounter: result.authenticationInfo.newCounter,
      };
    },
  };
}
