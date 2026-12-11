import {
  configureParticipantAccessKey,
  deriveParticipantAccessToken,
} from '@nennbox/adapter-postgres';

/**
 * Integration-test support for personal mail links (#291). The outbox holds a
 * nonce, never the bearer; the worker derives it with the shared key. Tests
 * configure a key for the minting side and rebuild the token the same way.
 */
const testKey = 'cd'.repeat(32);
export const useTestParticipantAccessKey = () =>
  configureParticipantAccessKey(testKey);
export const participantTokenOf = (mail: {
  variables: Record<string, unknown>;
}) => deriveParticipantAccessToken(testKey, String(mail.variables.accessNonce));
