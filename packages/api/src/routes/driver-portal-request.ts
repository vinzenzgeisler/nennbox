import type { ParticipantLocale } from '@nennbox/contracts';
import type { RequestContext } from '@nennbox/core';
import type { ApiDeps } from '../types.js';
import { logMissingParticipantAccessKey } from '../participant-access-key-check.js';
import { withParticipantRequestTiming } from './participant-request-timing.js';

/** Lookup/enqueue failures must not reveal whether the address exists. */
export async function requestDriverPortalAccess(
  deps: ApiDeps,
  context: RequestContext,
  eventSlug: string,
  email: string,
  locale: ParticipantLocale,
): Promise<void> {
  await withParticipantRequestTiming(async () => {
    try {
      const capabilities = await deps.organizationCapabilities?.(context);
      if (!capabilities || capabilities.includes('mail.delivery')) {
        logMissingParticipantAccessKey(deps.logger, 'driver-portal/request');
        await deps.driverPortal?.request(context, eventSlug, email, locale);
      }
    } catch {
      // Database errors can contain recipient addresses or tokens: never log them.
      deps.logger.warn('Driver portal access request failed', {
        organizationId: context.organizationId,
        correlationId: context.correlationId,
      });
    }
  });
}
