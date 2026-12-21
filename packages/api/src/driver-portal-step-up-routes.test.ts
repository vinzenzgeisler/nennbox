import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';
import type { Entry } from '@nennbox/core';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const entryId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const token = 'a'.repeat(43);
const cookie = `driver_portal_session=${token}`;
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };
const path = `/public/driver-portal/entries/${entryId}`;

function fixture(details?: NonNullable<Entry['adminDetails']>) {
  const submitChanges = vi.fn();
  const deleteHealthData = vi.fn();
  const driverPortal = {
    session: async () => ({ groupId: 'g', eventId: 'e' }),
    view: async () => ({ entries: [{ id: entryId }] }),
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
      entries: {
        getById: async (_ctx, id) =>
          id === entryId ? ({ id, adminDetails: details } as Entry) : null,
        transition: async () => null,
        softDelete: async () => null,
      },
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
  it('rejects a partial change request that makes the stored emergency contact equal the driver', async () => {
    const f = fixture({
      driver: {
        name: 'Anna Fahrer',
        firstName: 'Anna',
        lastName: 'Fahrer',
        dateOfBirth: null,
        country: null,
        email: null,
        emailVerified: false,
        phone: '+49 1234',
        emergencyContactName: 'Eva Kontakt',
        emergencyContactPhone: '+49 5678',
      },
      vehicle: { make: 'NSU', model: 'TT', year: 1970 },
      eventClass: { code: 'A', name: 'A' },
      startNumber: null,
      customAnswers: [],
    });
    const response = await f.app.request(
      path,
      {
        method: 'PATCH',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          changes: { firstName: 'Eva', lastName: 'Kontakt' },
        }),
      },
      remote,
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: 'distinct_participants',
      violations: ['emergencyContactMatchesDriver'],
    });
    expect(f.submitChanges).not.toHaveBeenCalled();
  });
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

  it('returns only violation codes for transactionally detected sibling passenger conflicts', async () => {
    const f = fixture();
    f.submitChanges.mockResolvedValue({
      result: 'refused',
      refused: [{ key: 'firstName', reason: 'invalid' }],
      violations: ['passengerMatchesDriver'],
    });
    const response = await f.app.request(
      path,
      {
        method: 'PATCH',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ changes: { firstName: 'Bea' } }),
      },
      remote,
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: 'distinct_participants',
      violations: ['passengerMatchesDriver'],
    });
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
