import {
  configureParticipantAccessKey,
  participantAccessKey,
} from '@nennbox/adapter-postgres';
import { consoleLogger, type Logger } from '@nennbox/core';

const message =
  'TEAM_INVITATION_TOKEN_KEY is not set: personal participant links and step-up codes cannot be minted, so no access mail is queued (#291)';

/**
 * Personal participant links and codes are derived with `TEAM_INVITATION_TOKEN_KEY`.
 * Without it the participant answers stay uniform ("check your mailbox", no
 * enumeration) but no mail is queued. Operators must see that in the log, at
 * start-up and on every request that silently cannot be served.
 */
export function logMissingParticipantAccessKey(
  logger: Logger,
  where: string,
): boolean {
  if (participantAccessKey()) return false;
  logger.error(message, { where });
  return true;
}

/**
 * Start-up wiring of the key for every assembly that passes
 * `invitationTokenKey` to `createProductApi`, like the worker does. With
 * participant access active (mail and canonical origin) a missing key is logged.
 */
export function setUpParticipantAccessKey(options: {
  invitationTokenKey?: string | undefined;
  logger?: Logger | undefined;
  mail?: unknown;
  canonicalOrigin?: unknown;
}): void {
  if (options.invitationTokenKey)
    configureParticipantAccessKey(options.invitationTokenKey);
  if (options.mail && options.canonicalOrigin)
    logMissingParticipantAccessKey(options.logger ?? consoleLogger, 'start-up');
}
