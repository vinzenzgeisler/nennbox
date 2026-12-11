import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const entryId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const token = 'a'.repeat(43);
const cookie = `driver_portal_session=${token}`;
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };
const path = `/public/driver-portal/entries/${entryId}`;

function fixture() {
  const submitChanges = vi.fn();
  const deleteHealthData = vi.fn();
  const driverPortal = {
    session: async () => ({ groupId: 'g', eventId: 'e' }),
    submitChanges,
    deleteHealthData,
  } as unknown as DriverPortalRepository;
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: organization },
      organizations: { getById: async () => null, update: async () => null },
      events: {
        listByOrganization: async () => [],
        getById: async () => null,
        getMutationEvent: async () => null,
      },
      driverPortal,
      objectStorage: {} as never,
      publicRegistration: testRegistration(
        {},
        createInMemoryRegistrationRateLimiter({ now: () => 0 }),
      ),
    }),
  );
  return { app, submitChanges, deleteHealthData };
}

/** Review finding P0-1 (PR #306): sensitive actions answer 403 step_up_required. */
describe('driver portal step-up enforcement routes', () => {
  it('answers a refused sensitive field with 403 step_up_required, never with the unchanged list', async () => {
    const f = fixture();
    f.submitChanges.mockResolvedValue({
      result: 'refused',
      refused: [
        { key: 'make', reason: 'locked' },
        { key: 'bloodGroup', reason: 'step_up' },
      ],
    });
    const response = await f.app.request(
      path,
      {
        method: 'PATCH',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ changes: { bloodGroup: 'A+' } }),
      },
      remote,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'step_up_required' });
  });

  it('keeps ordinary refusals at 422', async () => {
    const f = fixture();
    f.submitChanges.mockResolvedValue({
      result: 'refused',
      refused: [{ key: 'make', reason: 'locked' }],
    });
    const response = await f.app.request(
      path,
      {
        method: 'PATCH',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ changes: { make: 'Porsche' } }),
      },
      remote,
    );
    expect(response.status).toBe(422);
  });

  it('answers health-data deletion without a step-up with 403 step_up_required', async () => {
    const f = fixture();
    f.deleteHealthData.mockResolvedValue('step_up_required');
    const response = await f.app.request(
      `${path}/health-data`,
      { method: 'DELETE', headers: { cookie } },
      remote,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'step_up_required' });
  });
});
