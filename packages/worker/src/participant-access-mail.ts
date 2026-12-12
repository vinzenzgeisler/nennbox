import {
  deriveParticipantAccessToken,
  deriveParticipantStepUpCode,
  deriveParticipantEmailChangeCode,
} from '@nennbox/adapter-postgres';

/**
 * Personal participant links and step-up codes (#291): the outbox carries a
 * public nonce only; the bearer token and the code digits are derived here
 * from the shared server key, in memory, when the mail is rendered. The link
 * variable holds the plain portal path; the fragment is appended and the whole
 * link is bound to the canonical origin afterwards.
 */
export function withParticipantAccess(
  templateKey: string,
  key: string | undefined,
  variables: Record<string, string>,
  linkVariable: string | undefined,
): void {
  const nonce = variables.accessNonce;
  if (!nonce || templateKey.startsWith('participant-memory')) return;
  if (templateKey === 'driver-portal-email-change') {
    variables.code = deriveParticipantEmailChangeCode(key, nonce);
    return;
  }
  if (templateKey === 'driver-portal-stepup') {
    variables.code = deriveParticipantStepUpCode(key, nonce);
    return;
  }
  if (linkVariable)
    variables[linkVariable] =
      `${variables[linkVariable] ?? ''}#token=${deriveParticipantAccessToken(key, nonce)}`;
}
