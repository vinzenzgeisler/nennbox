import { eq } from 'drizzle-orm';
import {
  isValidStaffSessionPolicy,
  staffSessionPolicy,
  type StaffSessionPolicy,
} from '@nennbox/core';
import type { Database } from './database.js';
import { organizations, organizationAudit } from './schema/organization.js';
import { staffSessionPolicies } from './staff-session-policy-schema.js';

/** Bound once to the configured Community organization, never to client input. */
export function createStaffSessionPolicyRepository(
  db: Database,
  organizationId: string,
) {
  const get = async (): Promise<StaffSessionPolicy> => {
    const [row] = await db
      .select()
      .from(staffSessionPolicies)
      .where(eq(staffSessionPolicies.organizationId, organizationId));
    return row
      ? {
          idleTimeoutMs: row.idleTimeoutHours * 3_600_000,
          absoluteTimeoutMs: row.absoluteTimeoutDays * 86_400_000,
        }
      : staffSessionPolicy;
  };
  return {
    get,
    async update(policy: StaffSessionPolicy, actor: string) {
      if (!isValidStaffSessionPolicy(policy))
        throw new Error('Invalid staff session policy');
      return db.transaction(async (tx) => {
        const [org] = await tx
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
          .for('update');
        if (!org) throw new Error('Organization not found');
        const [before] = await tx
          .select()
          .from(staffSessionPolicies)
          .where(eq(staffSessionPolicies.organizationId, organizationId));
        const values = {
          idleTimeoutHours: policy.idleTimeoutMs / 3_600_000,
          absoluteTimeoutDays: policy.absoluteTimeoutMs / 86_400_000,
        };
        await tx
          .insert(staffSessionPolicies)
          .values({ organizationId, ...values })
          .onConflictDoUpdate({
            target: staffSessionPolicies.organizationId,
            set: values,
          });
        await tx.insert(organizationAudit).values({
          organizationId,
          actor,
          beforeValues: {
            staffSessionPolicy: before
              ? {
                  idleTimeoutMs: before.idleTimeoutHours * 3_600_000,
                  absoluteTimeoutMs: before.absoluteTimeoutDays * 86_400_000,
                }
              : staffSessionPolicy,
          },
          afterValues: { staffSessionPolicy: policy },
        });
        return policy;
      });
    },
  };
}
