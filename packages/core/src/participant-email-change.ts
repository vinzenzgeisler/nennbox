import type { ParticipantLocale } from '@nennbox/contracts';
import type { RequestContext } from './context.js';

/** Address changes require a fresh existing step-up at both ends. */
export interface ParticipantEmailChangeRepository {
  requestEmailChange(
    ctx: RequestContext,
    token: string,
    email: string,
    locale: ParticipantLocale,
  ): Promise<boolean | 'step_up_required'>;
  confirmEmailChange(
    ctx: RequestContext,
    token: string,
    code: string,
  ): Promise<boolean | 'step_up_required'>;
}

export { participantAccessTokenPattern } from '@nennbox/contracts';
