import { describe, expect, it, vi } from 'vitest';
import { organizationId } from '@nennbox/core';
import type { Entry } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
const org = '10000000-0000-4000-8000-000000000001';
const event = '20000000-0000-4000-8000-000000000001';
const left = '30000000-0000-4000-8000-000000000001';
const right = '30000000-0000-4000-8000-000000000002';
const path =
  '/admin/events/' + event + '/duplicate-pairs/' + left + '/' + right;
function appFor(permissions: string[], foreign = false) {
  const dismiss = vi.fn(async () => !foreign);
  const messageCounts = vi.fn(async () => ({}));
  const app = createApp(
    testDeps({
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      config: {
        deploymentMode: 'community',
        organizationId: organizationId(org),
      },
      authenticator: {
        authenticate: async () => ({ issuer: 'test', subject: 'test' }),
      },
      memberships: { resolvePermissions: async () => new Set(permissions) },
      entries: {
        getById: async (_ctx, id) =>
          ({
            id,
            eventId: foreign && id === right ? right : event,
            organizationId: org,
          }) as Entry,
        listAdmin: async () => ({ items: [], total: 0 }),
        countByStatus: async () => ({}),
        transition: async () => null,
        softDelete: async () => null,
      },
      duplicatePairs: { dismiss, messageCounts },
    }),
  );
  return { app, dismiss, messageCounts };
}
describe('duplicate pair HTTP boundary', () => {
  it.each([
    { permissions: [] },
    { permissions: ['entry:write'] },
    { permissions: ['entry:read'] },
  ])('denies dismissal without inspect: %j', async ({ permissions }) => {
    const { app, dismiss } = appFor(permissions);
    expect(
      (await app.request(path + '/dismiss', { method: 'POST' })).status,
    ).toBe(403);
    expect(dismiss).not.toHaveBeenCalled();
  });
  it('allows inspect and supplies the verified context and actor', async () => {
    const { app, dismiss } = appFor(['entry:inspect']);
    expect(
      (await app.request(path + '/dismiss', { method: 'POST' })).status,
    ).toBe(200);
    expect(dismiss).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: org }),
      event,
      left,
      right,
      'test|test',
    );
  });
  it('requires read for comparison', async () => {
    const { app, messageCounts } = appFor(['entry:inspect']);
    expect((await app.request(path)).status).toBe(403);
    expect(messageCounts).not.toHaveBeenCalled();
  });
  it('returns 404 for a different event before reading message counts', async () => {
    const { app, messageCounts } = appFor(['entry:read'], true);
    expect((await app.request(path)).status).toBe(404);
    expect(messageCounts).not.toHaveBeenCalled();
  });
  it('returns 404 when dismissal cannot find both scoped entries', async () => {
    const { app } = appFor(['entry:inspect'], true);
    expect(
      (await app.request(path + '/dismiss', { method: 'POST' })).status,
    ).toBe(404);
  });
});
