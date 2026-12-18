import { driverPortalAuditEvents } from '../../schema/driver-portal.js';
import type { MailOutboxExecutor } from '../../mail-outbox.js';

export type AuditAction =
  | 'logout'
  | 'logout-all'
  | 'redeem'
  | 'revoke'
  | 'step-up-request'
  | 'step-up-confirm'
  | 'step-up-fail'
  | 'challenge-confirm'
  | 'challenge-fail'
  | 'challenge-lock';

export const auditParticipantAccess = async (
  tx: MailOutboxExecutor,
  args: {
    organizationId: string;
    eventId: string;
    registrationGroupId: string;
    sessionId?: string | null;
    action: AuditAction;
    actor?: string;
  },
) => {
  const [row] = await tx
    .insert(driverPortalAuditEvents)
    .values({
      organizationId: args.organizationId,
      eventId: args.eventId,
      registrationGroupId: args.registrationGroupId,
      sessionId: args.sessionId ?? null,
      action: args.action,
      actor: args.actor ?? null,
    })
    .returning({ id: driverPortalAuditEvents.id });
  return row!.id;
};
