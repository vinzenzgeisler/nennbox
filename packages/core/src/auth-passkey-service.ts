import type { StaffAccount } from './auth.js';
import type {
  StaffPasskeyStore,
  StaffPasskeyCrypto,
  StaffRegistrationResponse,
  StaffAuthenticationResponse,
} from './auth-passkey.js';
import {
  normalizePasskeyName,
  isValidPasskeyChallengeToken,
} from './auth-passkey-validation.js';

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
      sessionTokenHash: string,
    ) {
      const existing = await input.store.listDescriptors(account.id);
      const secret = challenge();
      const options = await input.crypto.registrationOptions({
        rpID: input.rpID,
        userID: new TextEncoder().encode(account.id),
        userName: account.email,
        userDisplayName: account.displayName || account.email,
        challenge: input.issueToken(),
        excludeCredentials: existing,
      });
      const stored = await input.store.createRegistrationChallenge({
        accountId: account.id,
        sessionTokenHash,
        tokenHash: secret.tokenHash,
        challenge: options.challenge,
        now: input.now(),
      });
      if (stored === 'reauthentication_required') return { status: stored };
      return stored ? { options, challengeToken: secret.token } : null;
    },
    async verifyRegistration(request: {
      account: Pick<StaffAccount, 'id' | 'email' | 'displayName'>;
      sessionTokenHash: string;
      challengeToken: unknown;
      response: StaffRegistrationResponse;
      name: unknown;
    }) {
      const name = normalizePasskeyName(request.name);
      if (!name || !isValidPasskeyChallengeToken(request.challengeToken))
        return { status: 'invalid' as const };
      return input.store.completeRegistration({
        accountId: request.account.id,
        sessionTokenHash: request.sessionTokenHash,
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
    async authenticationOptions(stepUp?: {
      accountId: string;
      sessionTokenHash: string;
    }) {
      const secret = challenge();
      const options = await input.crypto.authenticationOptions({
        rpID: input.rpID,
        challenge: input.issueToken(),
      });
      await input.store.createAuthenticationChallenge({
        tokenHash: stepUp
          ? input.digestToken(
              'staff-step-up\0' + stepUp.sessionTokenHash + '\0' + secret.token,
            )
          : secret.tokenHash,
        ...(stepUp ? { stepUp } : {}),
        challenge: options.challenge,
        now: input.now(),
      });
      return { options, challengeToken: secret.token };
    },
    async verifyAuthentication(request: {
      stepUp?: { accountId: string };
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
        tokenHash: input.digestToken(
          request.stepUp
            ? 'staff-step-up\0' +
                request.sessionTokenHash +
                '\0' +
                request.challengeToken
            : request.challengeToken,
        ),
        ...(request.stepUp ? { stepUp: request.stepUp } : {}),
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
