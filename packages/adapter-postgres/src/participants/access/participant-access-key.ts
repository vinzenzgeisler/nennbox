import { createHmac, randomBytes } from 'node:crypto';
import { ProviderError } from '@nennbox/core';

/**
 * Same discipline as team invitations and the participant memory (#291, review
 * P1-2): the persistent mail outbox carries only a public random nonce. The
 * bearer token of a personal mail link and the digits of a step-up code are
 * derived from that nonce with the shared server key, in API and worker memory
 * only. A database dump or backup alone therefore holds no usable credential.
 * The purpose is part of the MAC input, so an access token can never be
 * replayed as a step-up code or as any other derived secret.
 */
let configuredKey: string | undefined;

/** Called once at API and worker start-up with the shared `TEAM_INVITATION_TOKEN_KEY`. */
export function configureParticipantAccessKey(key: string | undefined) {
  if (key !== undefined && !/^[a-f0-9]{64}$/i.test(key))
    throw new ProviderError(
      'not_configured',
      'Participant access key must be 64 hex characters',
    );
  configuredKey = key;
}
/** Without a key no credential can be minted; mails then carry the plain portal path. */
export const participantAccessKey = () => configuredKey;

const nonceShape = /^[A-Za-z0-9_-]{43}$/;
export const newParticipantAccessNonce = () =>
  randomBytes(32).toString('base64url');

const mac = (
  key: string | undefined,
  purpose:
    | 'access'
    | 'step-up'
    | 'step-up-hash'
    | 'email-change'
    | 'email-change-hash',
  input: string,
) => {
  if (!key || !/^[a-f0-9]{64}$/i.test(key))
    throw new ProviderError(
      'not_configured',
      'Participant access key is not configured',
    );
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update(`participant-access:${purpose}:${input}`)
    .digest();
};
const checkedNonce = (nonce: string) => {
  if (!nonceShape.test(nonce))
    throw new ProviderError(
      'invalid_input',
      'Invalid participant access nonce',
    );
  return nonce;
};

/** The bearer of a personal mail link, 43 base64url characters. */
export const deriveParticipantAccessToken = (
  key: string | undefined,
  nonce: string,
) => mac(key, 'access', checkedNonce(nonce)).toString('base64url');

/** The six digits of a step-up code mail. */
export const deriveParticipantStepUpCode = (
  key: string | undefined,
  nonce: string,
) =>
  String(
    mac(key, 'step-up', checkedNonce(nonce)).readUInt32BE(0) % 1_000_000,
  ).padStart(6, '0');

/** What the database keeps of a step-up code: keyed, so six digits cannot be read back from a dump. */
export const hashParticipantStepUpCode = (
  key: string | undefined,
  sessionId: string,
  code: string,
) => mac(key, 'step-up-hash', `${sessionId}:${code}`).toString('hex');

/** Purpose-separated email verification code, derived only in API/worker memory. */
export const deriveParticipantEmailChangeCode = (
  key: string | undefined,
  nonce: string,
) =>
  String(
    mac(key, 'email-change', checkedNonce(nonce)).readUInt32BE(0) % 1_000_000,
  ).padStart(6, '0');
export const hashParticipantEmailChangeCode = (
  key: string | undefined,
  sessionId: string,
  code: string,
) => mac(key, 'email-change-hash', `${sessionId}:${code}`).toString('hex');
