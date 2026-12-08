import { eq } from 'drizzle-orm';
import {
  organizations,
  runAutomaticReminders,
  type Database,
} from '@nennbox/adapter-postgres';
import {
  organizationId as asOrganizationId,
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type DeploymentMode,
} from '@nennbox/core';

/**
 * Automatic payment reminders (#285). Runs per tenant: only events that switched the automatic
 * reminder on (default off) are touched, and each invoice is re-checked under its own lock, so a
 * retried or concurrent run never sends a level twice.
 */
export function createPaymentRemindersTask(deps: {
  db: Database;
  deploymentMode: DeploymentMode;
  canonicalOrigin: CanonicalOrigin;
  providerConfigured: boolean;
  communityOrganizationId?: string;
}) {
  return async () => {
    const tenantIds = deps.communityOrganizationId
      ? [deps.communityOrganizationId]
      : (
          await deps.db
            .select({ id: organizations.id })
            .from(organizations)
            .where(eq(organizations.status, 'active'))
        ).map((organization) => organization.id);
    for (const organizationId of tenantIds) {
      const origin = await resolveCanonicalOrigin(deps.canonicalOrigin, {
        deploymentMode: deps.deploymentMode,
        organizationId: asOrganizationId(organizationId),
      });
      await runAutomaticReminders(deps.db, organizationId, {
        origin,
        providerConfigured: deps.providerConfigured,
        limit: 100,
      });
    }
  };
}
