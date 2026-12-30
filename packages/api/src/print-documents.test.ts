import { createOriginGuard } from './origin-guard.js';
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import {
  organizationId,
  type ArtifactJobEnqueueInput,
  type RequestContext,
} from '@nennbox/core';
import {
  registerPrintSettingsRoutes,
  registerPrintStorageRoutes,
} from './routes/print-documents.js';
import { testDeps } from './testing.js';

const org = organizationId('10000000-0000-4000-8000-000000000001');
const eventId = '20000000-0000-4000-8000-000000000001';
const entryId = '30000000-0000-4000-8000-000000000001';
const settings = {
  waiverText: 'Text {verein} {veranstaltung}',
  stations: ['paperwork'],
  fields: ['driver'],
  waiverMode: 'on_site' as const,
};
function build(
  permissions = ['entry:print', 'event:write', 'entry:write', 'entry:inspect'],
) {
  const app = new Hono();
  const enqueue = vi.fn(
    async (_ctx: RequestContext, input: ArtifactJobEnqueueInput) => ({
      ok: true,
      job: { id: entryId, status: 'queued', ...input },
    }),
  );
  const save = vi.fn(async () => true);
  const mark = vi.fn(async () => true);
  const deps = testDeps({
    config: { deploymentMode: 'community', organizationId: org },
    organizations: { getById: async () => null, update: async () => null },
    events: {
      listByOrganization: async () => [],
      getById: async (_ctx, id) =>
        id === eventId ? ({ id: eventId } as never) : null,
    },
    printDocuments: {
      getSettings: async (_ctx, id) => (id === eventId ? settings : null),
      saveSettings: save,
      markWaiver: mark,
      listEntries: async () => [{ entryId }] as never,
    },
    artifactJobs: { enqueue: enqueue as never },
  });
  const context = {
    app,
    deps,
    mode: 'community' as const,
    communityOrganizationId: org,
    resolvePublicContext: async () => null,
    originGuard: createOriginGuard({}),
    requireMember: async (_request: Request, permission?: string) =>
      permission && !permissions.includes(permission)
        ? {
            ok: false as const,
            error: 'Forbidden' as const,
            status: 403 as const,
          }
        : {
            ok: true as const,
            context: {
              deploymentMode: 'community' as const,
              organizationId: org,
              correlationId: 'print-test',
              permissions: new Set(permissions),
              capabilities: new Set<string>(),
            },
          },
  };
  registerPrintSettingsRoutes(context);
  registerPrintStorageRoutes(context);
  return { app, enqueue, save, mark };
}
const json = (body: unknown, method = 'POST', key = 'test-key') => ({
  method,
  headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
  body: JSON.stringify(body),
});
describe('core paper printing routes', () => {
  it('rejects duplicate stations and fields as bad requests, before saving', async () => {
    const { app, save } = build();
    for (const duplicate of [
      { stations: ['paperwork', 'paperwork'] },
      { fields: ['driver', 'driver'] },
    ]) {
      const response = await app.request(
        `/admin/events/${eventId}/print-settings`,
        json({ ...settings, ...duplicate }, 'PUT'),
      );
      expect(response.status).toBe(400);
    }
    expect(save).not.toHaveBeenCalled();
  });
  it('stores the waiver mode with event:write only and rejects unknown modes', async () => {
    const { app, save } = build();
    const put = (body: unknown) =>
      app.request(`/admin/events/${eventId}/print-settings`, json(body, 'PUT'));
    expect((await put({ ...settings, waiverMode: 'off' })).status).toBe(200);
    expect(save).toHaveBeenLastCalledWith(expect.anything(), eventId, {
      ...settings,
      waiverMode: 'off',
    });
    expect((await put({ ...settings, waiverMode: 'sometimes' })).status).toBe(
      400,
    );
    const withoutMode = {
      waiverText: settings.waiverText,
      stations: settings.stations,
      fields: settings.fields,
    };
    expect((await put(withoutMode)).status).toBe(200);
    expect(save).toHaveBeenLastCalledWith(
      expect.anything(),
      eventId,
      withoutMode,
    );
    expect(save).toHaveBeenCalledTimes(2);
    const reader = build(['entry:print']);
    expect(
      (
        await reader.app.request(
          `/admin/events/${eventId}/print-settings`,
          json({ ...settings, waiverMode: 'off' }, 'PUT'),
        )
      ).status,
    ).toBe(403);
    expect(reader.save).not.toHaveBeenCalled();
  });
  it('allows scrutineer receipt via entry:inspect, but not entry:write alone', async () => {
    for (const [permissions, status] of [
      [['entry:inspect'], 200],
      [['entry:write'], 403],
    ] as const) {
      const { app } = build([...permissions]);
      expect(
        (
          await app.request(
            `/admin/events/${eventId}/entries/${entryId}/waiver`,
            json({ received: true }, 'PATCH'),
          )
        ).status,
      ).toBe(status);
    }
  });
  it('queues exact batch filters or one entry using the audited artifact repository', async () => {
    const { app, enqueue } = build();
    const response = await app.request(
      `/admin/events/${eventId}/print-documents`,
      json({
        kind: 'waiver_pdf',
        filters: { acceptanceStatus: 'accepted', waiverReceived: false },
      }),
    );
    expect(response.status).toBe(202);
    expect(enqueue.mock.calls[0]?.[1]).toMatchObject({
      kind: 'waiver_pdf',
      eventId,
      filters: { acceptanceStatus: 'accepted', waiverReceived: false },
    });
    expect(
      (
        await app.request(
          `/admin/events/${eventId}/print-documents`,
          json({ kind: 'stamp_card_pdf', entryId }),
        )
      ).status,
    ).toBe(202);
    expect(enqueue.mock.calls[1]?.[1]).toMatchObject({ filters: { entryId } });
  });
  it('queues normalized selection and accepted-only scopes and rejects mixed scopes', async () => {
    const { app, enqueue } = build();
    const url = `/admin/events/${eventId}/print-documents`;
    expect(
      (
        await app.request(
          url,
          json({ kind: 'waiver_pdf', entryIds: [entryId, entryId] }),
        )
      ).status,
    ).toBe(202);
    expect(enqueue.mock.calls[0]?.[1].filters).toEqual({ entryIds: [entryId] });
    expect(
      (
        await app.request(
          url,
          json({ kind: 'stamp_card_pdf', acceptedOnly: true }),
        )
      ).status,
    ).toBe(202);
    expect(enqueue.mock.calls[1]?.[1].filters).toEqual({ acceptedOnly: true });
    for (const body of [
      { entryIds: [] },
      { entryIds: ['invalid'] },
      { entryIds: [entryId], filters: {} },
      { acceptedOnly: true, entryId },
    ]) {
      expect(
        (await app.request(url, json({ kind: 'waiver_pdf', ...body }))).status,
      ).toBe(400);
    }
    expect(enqueue).toHaveBeenCalledTimes(2);
  });
  it('rejects invalid fixed lists and foreign events without a write', async () => {
    const { app, save, enqueue } = build();
    expect(
      (
        await app.request(
          `/admin/events/${eventId}/print-settings`,
          json({ ...settings, stations: ['arbitrary'] }, 'PUT'),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/admin/events/${entryId}/print-documents`,
          json({ kind: 'waiver_pdf' }),
        )
      ).status,
    ).toBe(404);
    expect(save).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });
  it('requires office printing permission independently of entry read', async () => {
    const { app, enqueue, mark } = build(['entry:read']);
    expect(
      (
        await app.request(
          `/admin/events/${eventId}/print-documents`,
          json({ kind: 'waiver_pdf' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          `/admin/events/${eventId}/entries/${entryId}/waiver`,
          json({ received: true }, 'PATCH'),
        )
      ).status,
    ).toBe(403);
    expect(enqueue).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
  });
  it('saves event text and records receipt without electronic signing', async () => {
    const { app, save, mark } = build();
    expect(
      (
        await app.request(
          `/admin/events/${eventId}/print-settings`,
          json(settings, 'PUT'),
        )
      ).status,
    ).toBe(200);
    expect(save).toHaveBeenCalledWith(expect.anything(), eventId, settings);
    expect(
      (
        await app.request(
          `/admin/events/${eventId}/entries/${entryId}/waiver`,
          json({ received: true }, 'PATCH'),
        )
      ).status,
    ).toBe(200);
    expect(mark).toHaveBeenCalledWith(
      expect.anything(),
      eventId,
      entryId,
      true,
    );
  });
});
