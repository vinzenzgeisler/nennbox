import { describe, expect, it } from 'vitest';
import {
  organizationId,
  permissionsForRole,
  membershipRoles,
  type Entry,
} from '@nennbox/core';
import { createApp } from './index.js';
import { testDeps } from './testing.js';

const org = organizationId('11111111-1111-4111-8111-111111111111');
const entryId = '33333333-3333-4333-8333-333333333333';

/** #321: the office history of an entry carries the summarised security question failures. */
function appWith(permissions: string[], seen: string[] = []) {
  return createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: org },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      authenticator: {
        authenticate: async () => ({
          issuer: 'https://id.example',
          subject: 'admin',
        }),
      },
      memberships: { resolvePermissions: async () => new Set(permissions) },
      entries: {
        getById: async (ctx, id) => {
          seen.push(ctx.organizationId);
          return id === entryId
            ? ({
                id,
                organizationId: ctx.organizationId,
                adminHistory: [
                  {
                    id: 'a',
                    kind: 'entry',
                    label: 'portal_challenge_failed',
                    actor: 'driver-portal',
                    occurredAt: '2026-12-12T13:02:00.000Z',
                    endedAt: '2026-12-12T13:05:00.000Z',
                    count: 3,
                    detail: '',
                  },
                ],
                adminDetails: {
                  challengeLock: { lockedAt: '2026-12-12T13:05:00.000Z' },
                },
              } as unknown as Entry)
            : null;
        },
        transition: async () => null,
        softDelete: async () => null,
      },
      entryWorkflows: { getPinnedForEntry: async () => null },
      entryAdminActions: {
        availableActions: async () => [],
        perform: async () => ({ status: 'updated' }),
      },
    }),
  );
}

describe('security question failures in the entry detail (#321)', () => {
  it.each(membershipRoles)(
    'shows the summary and the lock exactly to roles that may read the entry (%s)',
    async (role) => {
      const seen: string[] = [];
      const response = await appWith(
        [...permissionsForRole(role)],
        seen,
      ).request(`/admin/entries/${entryId}`);
      if (!permissionsForRole(role).has('entry:read')) {
        expect(response.status).toBe(403);
        expect(JSON.stringify(await response.json())).not.toMatch(
          /portal_challenge|challengeLock/,
        );
        return;
      }
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.adminHistory[0]).toMatchObject({
        label: 'portal_challenge_failed',
        count: 3,
        endedAt: '2026-12-12T13:05:00.000Z',
      });
      expect(body.adminDetails.challengeLock).toEqual({
        lockedAt: '2026-12-12T13:05:00.000Z',
      });
      // Only the caller's own tenant is asked.
      expect(seen).toEqual([org]);
    },
  );
});
