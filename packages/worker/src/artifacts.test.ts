import { describe, expect, it } from 'vitest';
import { createArtifactTask } from './artifacts.js';

const org = '11111111-1111-4111-8111-111111111111';
const event = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
const job = {
  id,
  organizationId: org as never,
  eventId: event,
  kind: 'entries_csv' as const,
  registrationGroupId: null,
  fields: ['driver', 'orgaCode', 'status', 'price'],
  filters: {},
  delimiter: ';' as const,
  expiresAt: null,
  idempotencyKey: 'csv-key',
  status: 'queued' as const,
  objectId: null,
  sha256: null,
  contentType: null,
  attempts: 0,
  error: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const envelope = {
  type: 'artifact.generate',
  schemaVersion: 1,
  organizationId: org,
  correlationId: 'csv-key',
  payload: { artifactJobId: id },
};

describe('artifact worker', () => {
  it('throws for a retry that finds an active claim instead of acknowledging it as complete', async () => {
    const activeJob = { ...job, status: 'processing' as const, attempts: 1 };
    let storageCalls = 0;
    const task = createArtifactTask({
      deploymentMode: 'cloud',
      getOrganization: async () => ({ status: 'active' }),
      jobs: {
        enqueue: async () => ({ ok: true as const, job: activeJob }),
        getById: async () => activeJob,
        listByEvent: async () => [],
        claim: async () => null,
        release: async () => {},
        complete: async () => {},
        fail: async () => {},
      },
      organizations: { getById: async () => null, update: async () => null },
      confirmations: { getByGroup: async () => null },
      exports: { listByEvent: async () => [] },
      storage: {
        put: async () => {
          storageCalls++;
          throw new Error('must not generate while another lease is active');
        },
        get: async () => null,
        delete: async () => {},
      },
    });

    await expect(
      task(envelope, {
        job: { id: 'graphile-retry', attempts: 2, max_attempts: 25 },
      }),
    ).rejects.toThrow('already processing; retry later');
    expect(storageCalls).toBe(0);
  });

  it('stores an organization-bound CSV and remains retryable after storage failures', async () => {
    let attempts = 0;
    let stored: Uint8Array | undefined;
    let finished = false;
    const task = createArtifactTask({
      deploymentMode: 'cloud',
      getOrganization: async () => ({ status: 'active' }),
      jobs: {
        enqueue: async () => ({ ok: true, job }),
        getById: async () => job,
        listByEvent: async () => [],
        claim: async (ctx, jobId) => {
          expect(ctx.organizationId).toBe(org);
          expect(jobId).toBe(id);
          return { ...job, claimToken: 'claim-token' };
        },
        release: async () => {},
        publishOutput: async (ctx, jobId, claimToken, upload) => {
          const ref = await upload('44444444-4444-4444-8444-444444444444');
          expect(ctx.organizationId).toBe(org);
          expect(jobId).toBe(id);
          expect(claimToken).toBe('claim-token');
          expect(ref.organizationId).toBe(org);
          finished = true;
        },
        complete: async () => {},
        fail: async () => {
          throw new Error('Should not be terminal');
        },
      },
      organizations: { getById: async () => null, update: async () => null },
      confirmations: { getByGroup: async () => null },
      exports: {
        listByEvent: async () => [
          {
            driver: '=1+1',
            vehicle: 'Car',
            class: 'GT',
            startNumber: null,
            orgaCode: '4K7QZ',
            status: 'custom_accepted',
            statusLabelDe: 'Zugelassen (Büro)',
            priceCents: 12505,
          },
          {
            driver: 'Anna; Müller',
            vehicle: 'Car',
            class: 'GT',
            startNumber: null,
            orgaCode: 'TEST1',
            status: 'waitlisted',
            priceCents: 0,
          },
          {
            driver: 'Ohne Preis',
            vehicle: 'Car',
            class: 'GT',
            startNumber: null,
            orgaCode: 'TEST2',
            status: 'pending',
            priceCents: null,
          },
        ],
      },
      storage: {
        put: async (input) => {
          expect(input.organizationId).toBe(org);
          attempts++;
          if (attempts === 1) throw new Error('temporary storage outage');
          stored = input.body;
          return {
            organizationId: org as never,
            objectId: '44444444-4444-4444-8444-444444444444',
            contentType: input.contentType,
            size: input.body.length,
            sha256: 'a'.repeat(64),
          };
        },
        get: async () => null,
        delete: async () => {},
      },
    });
    await expect(
      task(envelope, {
        job: { id: 'graphile-1', attempts: 1, max_attempts: 3 },
      }),
    ).rejects.toThrow('temporary storage outage');
    expect(finished).toBe(false);
    await task(envelope, {
      job: { id: 'graphile-1', attempts: 2, max_attempts: 3 },
    });
    expect(finished).toBe(true);
    const csv = new TextDecoder().decode(stored);
    expect(Array.from(stored?.slice(0, 3) ?? [])).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toContain(';');
    expect(csv).toContain('Nenncode');
    expect(csv).toContain('Zugelassen (Büro)');
    expect(csv).not.toContain('custom_accepted');
    expect(csv).toContain('125,05');
    expect(csv).not.toContain('12505');
    expect(csv).toContain('4K7QZ');
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"Anna; Müller";"TEST1";"Warteliste";"0,00"');
    expect(csv).toContain('"Ohne Preis";"TEST2";"Ausstehend";""');
  });
});
