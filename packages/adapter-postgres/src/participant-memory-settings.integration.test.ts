import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  defaultParticipantMemoryRetention,
  participantMemoryConsentTerms,
} from '@nennbox/core';
import {
  createDatabase,
  createParticipantMemoryCleanup,
  createParticipantMemoryRepository,
  events,
  migrate,
  organizations,
  participantMemoryConsents,
  participantMemoryProfiles,
} from './index.js';
import { organizationAudit } from './schema/organization.js';
import { origin, tokenKey } from './participant-memory-context.js';
import {
  adminContext,
  memoryFixture,
  publicContext,
} from './participant-memory-fixture.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('club participant memory settings', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    handle = await createDatabase(url!);
  }, 60_000);
  afterAll(async () => {
    if (!handle) return;
    for (const id of orgs) {
      await handle.db.delete(events).where(eq(events.organizationId, id));
      await handle.db.delete(organizations).where(eq(organizations.id, id));
    }
    await handle.pool.end();
  });
  it('preserves the effective deployment default of legacy consents before the first club change', async () => {
    const fx = memoryFixture(handle.db, orgs);
    const t = await fx.tenant('LegacyDefault');
    const email = 'legacy@example.test';
    await fx.registration(t, { email });
    const memory = createParticipantMemoryRepository(handle.db, {
      tokenKey,
      canonicalOrigin: origin,
      retention: { ...defaultParticipantMemoryRetention, defaultDays: 548 },
    });
    const admin = adminContext(t.org.id);
    const identity = { organizationId: t.org.id, email };
    await memory.configure(admin, { enabled: true });
    expect(
      await memory.grantConsent(
        publicContext(t.org.id),
        identity,
        participantMemoryConsentTerms.version,
      ),
    ).toBe(true);
    // Exactly the state produced by upgrading a pre-snapshot consent.
    await handle.db
      .update(participantMemoryConsents)
      .set({ retentionDays: null })
      .where(eq(participantMemoryConsents.organizationId, t.org.id));
    expect(
      (await memory.manage!(publicContext(t.org.id), identity))?.retentionDays,
    ).toBe(548);
    await memory.configure(admin, { retentionDays: 1095 });
    expect(
      (await memory.manage!(publicContext(t.org.id), identity))?.retentionDays,
    ).toBe(548);
    const [row] = await handle.db
      .select()
      .from(participantMemoryConsents)
      .where(eq(participantMemoryConsents.organizationId, t.org.id));
    expect(row?.retentionDays).toBe(548);
  });
  it('is off/730 without a row, rejects other roles and enforces 365–1095 including integer limits', async () => {
    const fx = memoryFixture(handle.db, orgs);
    const t = await fx.tenant('SettingsBounds');
    const memory = fx.repository();
    const ctx = adminContext(t.org.id);
    expect(await memory.settings(ctx)).toMatchObject({
      enabled: false,
      retentionDays: null,
      effectiveRetentionDays: 730,
    });
    await expect(
      memory.settings(adminContext(t.org.id, 'viewer')),
    ).rejects.toThrow();
    await expect(
      memory.configure(adminContext(t.org.id, 'viewer'), { enabled: true }),
    ).rejects.toThrow();
    for (const retentionDays of [365, 1095]) {
      expect(
        await memory.configure(ctx, { enabled: true, retentionDays }),
      ).toMatchObject({
        enabled: true,
        retentionDays,
        effectiveRetentionDays: retentionDays,
      });
    }
    for (const retentionDays of [364, 1096, 730.5, NaN])
      await expect(memory.configure(ctx, { retentionDays })).rejects.toThrow();
    const audits = await handle.db
      .select()
      .from(organizationAudit)
      .where(eq(organizationAudit.organizationId, t.org.id));
    expect(audits).toHaveLength(2);
    expect(audits[0]).toMatchObject({
      actor: ctx.subject!.issuer + '|' + ctx.subject!.subject,
      beforeValues: {
        participantMemory: { enabled: false, retentionDays: null },
      },
    });
    await memory.configure(ctx, { enabled: true, retentionDays: 1095 });
    expect(
      await handle.db
        .select()
        .from(organizationAudit)
        .where(eq(organizationAudit.organizationId, t.org.id)),
    ).toHaveLength(2);
  });
  it('changes only future consents, never revives expired memory, and leaves other tenants untouched', async () => {
    const fx = memoryFixture(handle.db, orgs);
    const a = await fx.tenant('FutureLocal');
    const b = await fx.tenant('FutureForeign');
    const memory = fx.repository();
    const email = 'earlier@example.test';
    const laterEmail = 'later@example.test';
    await fx.registration(a, { email });
    await fx.registration(a, { email: laterEmail });
    await fx.registration(b, { email });
    const grant = (org: string, address: string) =>
      memory.grantConsent(
        publicContext(org),
        { organizationId: org, email: address },
        participantMemoryConsentTerms.version,
      );
    await memory.configure(adminContext(a.org.id), {
      enabled: true,
      retentionDays: 365,
    });
    await memory.configure(adminContext(b.org.id), { enabled: true });
    expect(await grant(a.org.id, email)).toBe(true);
    expect(await grant(b.org.id, email)).toBe(true);
    const foreignBefore = await memory.settings(adminContext(b.org.id));
    await memory.configure(adminContext(a.org.id), { retentionDays: 1095 });
    expect(await grant(a.org.id, laterEmail)).toBe(true);
    const rows = await handle.db
      .select()
      .from(participantMemoryConsents)
      .where(eq(participantMemoryConsents.organizationId, a.org.id));
    expect(rows.find((row) => row.email === email)?.retentionDays).toBe(365);
    expect(rows.find((row) => row.email === laterEmail)?.retentionDays).toBe(
      1095,
    );
    await handle.db
      .update(participantMemoryConsents)
      .set({ lastUsedAt: sql.raw("now() - interval '366 days'") })
      .where(eq(participantMemoryConsents.organizationId, a.org.id));
    expect(
      (
        await memory.view(
          publicContext(a.org.id),
          { organizationId: a.org.id, email },
          a.next.event.slug,
        )
      )?.offer,
    ).toBeNull();
    expect(
      (
        await memory.manage!(publicContext(a.org.id), {
          organizationId: a.org.id,
          email: laterEmail,
        })
      )?.consent.granted,
    ).toBe(true);
    await memory.configure(adminContext(a.org.id), { retentionDays: 365 });
    expect(
      (
        await memory.manage!(publicContext(a.org.id), {
          organizationId: a.org.id,
          email: laterEmail,
        })
      )?.retentionDays,
    ).toBe(1095);
    const cleanup = createParticipantMemoryCleanup(
      handle.db,
      defaultParticipantMemoryRetention,
    );
    expect((await cleanup.cleanupOrganization(a.org.id)).consentsClosed).toBe(
      1,
    );
    const profiles = await handle.db
      .select()
      .from(participantMemoryProfiles)
      .where(eq(participantMemoryProfiles.organizationId, a.org.id));
    expect(profiles.map((row) => row.email)).toEqual([laterEmail]);
    expect(profiles[0]).toMatchObject({
      bloodGroup: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
    });
    expect(await memory.settings(adminContext(b.org.id))).toEqual(
      foreignBefore,
    );
    expect(
      await handle.db
        .select()
        .from(organizationAudit)
        .where(eq(organizationAudit.organizationId, b.org.id)),
    ).toHaveLength(1);
    await memory.configure(adminContext(a.org.id), { enabled: false });
    expect((await memory.settings(adminContext(b.org.id))).enabled).toBe(true);
    expect(
      await handle.db
        .select()
        .from(participantMemoryProfiles)
        .where(
          and(
            eq(participantMemoryProfiles.organizationId, a.org.id),
            eq(participantMemoryProfiles.email, laterEmail),
          ),
        ),
    ).toEqual([]);
  });
});
