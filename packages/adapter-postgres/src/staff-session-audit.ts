import type { TransactionDatabase } from './database.js';
import { staffEmailAudit } from './staff-email-code-schema.js';

/** Record state transitions and rejected passkey attempts, inside their mutation transaction. */
export async function auditStaffAuth(
  tx: TransactionDatabase,
  input: {
    action:
      | 'step-up-proven'
      | 'session-issued'
      | 'session-revoked'
      | 'setup-claimed'
      | 'passkey-registered'
      | 'passkey-renamed'
      | 'passkey-removed'
      | 'passkey-authenticated'
      | 'passkey-rejected';
    outcome?: 'accepted' | 'rejected' | 'limited';
    accountId?: string;
    sessionId?: string;
    organizationId?: string;
    now: Date;
  },
): Promise<void> {
  await tx.insert(staffEmailAudit).values({
    action: input.action,
    outcome: input.outcome ?? 'accepted',
    occurredAt: input.now,
    accountId: input.accountId ?? null,
    sessionId: input.sessionId ?? null,
    organizationId: input.organizationId ?? null,
  });
}
