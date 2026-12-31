import { afterAll, beforeAll, expect, it } from 'vitest';
import { inArray, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import { runMigrations } from 'graphile-worker';
import {
  createDatabase,
  migrate,
  organizations,
  events,
  userIdentities,
  organizationMemberships,
  entries,
  registrationGroups,
  emailOutbox,
  invoices,
  invoicePayments,
  type Database,
} from '@nennbox/adapter-postgres';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type RequestContext,
} from '@nennbox/core';
import { createProductApi } from './product.js';
import { useTestParticipantAccessKey } from './participant-access-support.js';
useTestParticipantAccessKey();
const url = process.env.NENNBOX_TEST_DATABASE_URL;
let db: Database;
let end: () => Promise<void>;
let app: Hono;
const tenants: string[] = [];
const identities: string[] = [];
beforeAll(async () => {
  if (!url) return;
  await migrate(url);
  await runMigrations({ connectionString: url });
  const created = await createDatabase(url);
  db = created.db;
  end = () => created.pool.end();
  for (const suffix of ['a', 'b']) {
    const [org] = await db
      .insert(organizations)
      .values({
        slug: 'preview-430-' + suffix + '-' + crypto.randomUUID(),
        name: 'Preview Club ' + suffix,
        timezone: 'UTC',
        locale: 'de',
        currency: 'EUR',
      })
      .returning();
    tenants.push(org!.id);
    const [identity] = await db
      .insert(userIdentities)
      .values({ issuer: 'https://preview430.test', subject: org!.id })
      .returning();
    identities.push(identity!.id);
    await db.insert(organizationMemberships).values({
      organizationId: org!.id,
      userIdentityId: identity!.id,
      role: 'admin',
    });
  }
  const resolve =
    (member: boolean) =>
    async (request: Request): Promise<RequestContext | null> => {
      const id = request.headers.get('x-preview-tenant');
      if (!id || !tenants.includes(id)) return null;
      return createRequestContext({
        deploymentMode: 'cloud',
        organizationId: organizationId(id),
        ...(member
          ? { subject: { issuer: 'https://preview430.test', subject: id } }
          : {}),
        permissions: member
          ? new Set([...permissionsForRole('admin'), 'role:admin'])
          : new Set(),
        capabilities: new Set(),
        correlationId: crypto.randomUUID(),
      });
    };
  // Deliberately no mail, canonical origin, payment or storage provider.
  app = createProductApi({
    db,
    edition: {
      deploymentMode: 'cloud',
      contexts: { public: resolve(false), member: resolve(true) },
    },
  });
}, 120_000);
afterAll(async () => {
  if (!db) return;
  try {
    await db.delete(events).where(inArray(events.organizationId, tenants));
    await db.delete(organizations).where(inArray(organizations.id, tenants));
    await db
      .delete(userIdentities)
      .where(inArray(userIdentities.id, identities));
  } finally {
    await end();
  }
});
it.skipIf(!url)(
  'admin form preview reads drafts only within its tenant and writes nothing, even without mail',
  async () => {
    const call = (
      tenant: string | null,
      method: string,
      path: string,
      data?: unknown,
    ) =>
      app.request(path, {
        method,
        headers: {
          ...(tenant ? { 'x-preview-tenant': tenant } : {}),
          ...(data === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      });
    const a = tenants[0]!;
    const draft = await call(a, 'POST', '/admin/events', {
      slug: 'preview-430-' + crypto.randomUUID(),
      name: 'Private draft 430',
      startsOn: '2031-07-01',
      endsOn: '2031-07-02',
    });
    expect(draft.status).toBe(201);
    const event = (await draft.json()) as { id: string; slug: string };
    const klass = await call(
      a,
      'POST',
      '/admin/events/' + event.id + '/classes',
      {
        name: 'Draft class 430',
        code: 'P430',
        vehicleType: 'car',
        sortOrder: 0,
        closed: false,
        maxParticipants: null,
      },
    );
    expect(klass.status).toBe(201);
    const config = await call(
      a,
      'PUT',
      '/admin/events/' + event.id + '/registration-form-config',
      {
        welcomeText: 'Private welcome 430',
        fields: { requestedStartNumber: { state: 'required' } },
      },
    );
    expect(config.status).toBe(200);
    const path =
      '/admin/events/by-slug/' + event.slug + '/registration-preview';
    const counters = async () =>
      (
        await db.execute(
          sql`SELECT (SELECT count(*) FROM ${entries}) AS entries, (SELECT count(*) FROM ${registrationGroups}) AS groups, (SELECT count(*) FROM ${emailOutbox}) AS mail, (SELECT count(*) FROM ${invoices}) AS invoices, (SELECT count(*) FROM ${invoicePayments}) AS payments`,
        )
      ).rows;
    const before = await counters();
    expect((await call(null, 'GET', path)).status).toBe(401);
    expect((await call(tenants[1]!, 'GET', path)).status).toBe(404);
    expect(
      (await call(tenants[1]!, 'GET', path + '/assets/unknown')).status,
    ).toBe(404);
    const response = await call(a, 'GET', path);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body = await response.json();
    expect(body).toMatchObject({
      event: { id: event.id, name: 'Private draft 430' },
      classes: [{ name: 'Draft class 430' }],
      registrationFormConfig: {
        welcomeText: 'Private welcome 430',
        fields: { requestedStartNumber: { state: 'required' } },
      },
      onlinePaymentAvailable: false,
      bankTransferAvailable: false,
    });
    expect(Object.keys(body).sort()).toEqual(
      [
        'bankTransferAvailable',
        'classes',
        'consents',
        'currency',
        'event',
        'form',
        'onlinePaymentAvailable',
        'organization',
        'pricing',
        'registrationFormConfig',
        'registrationSettings',
        'startNumberModes',
      ].sort(),
    );
    expect(
      (
        await call(
          a,
          'GET',
          '/public/organizations/' +
            a +
            '/events/' +
            event.slug +
            '/registration/form',
        )
      ).status,
    ).toBe(404);
    expect((await call(a, 'POST', path, {})).status).toBe(404);
    expect(await counters()).toEqual(before);
  },
  120_000,
);
