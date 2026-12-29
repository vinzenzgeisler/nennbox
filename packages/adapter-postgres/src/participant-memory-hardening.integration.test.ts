import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { participantMemoryConsentTerms } from '@nennbox/core';
import {
  createDatabase,
  entries,
  events,
  migrate,
  organizations,
  participantMemoryConsents,
  participantMemoryProfiles,
  refreshParticipantMemoryForGroup,
} from './index.js';
import { memoryFixture, publicContext } from './participant-memory-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const email = 'returning@example.test';
const slug = 'bergpreis-2030';
const version = participantMemoryConsentTerms.version;

describe.skipIf(!url)(
  'participant memory: #246 verification and tenant hardening',
  () => {
    let handle: Awaited<ReturnType<typeof createDatabase>>;
    const orgs: string[] = [];
    beforeAll(async () => {
      await migrate(url!);
      handle = await createDatabase(url!);
    }, 60_000);
    afterAll(async () => {
      if (!handle) return;
      try {
        for (const id of orgs) {
          await handle.db.delete(events).where(eq(events.organizationId, id));
          await handle.db.delete(organizations).where(eq(organizations.id, id));
        }
      } finally {
        await handle.pool.end();
      }
    });
    const f = () => memoryFixture(handle.db, orgs);

    it('rejects both crossed context/identity pairs before reading or taking another organization’s memory', async () => {
      const fx = f();
      const a = await fx.tenant('HardenA');
      const b = await fx.tenant('HardenB');
      await fx.registration(a, { email, firstName: 'Alice', make: 'Alfa' });
      await fx.registration(b, { email, firstName: 'Bob', make: 'BMW' });
      const sa = await fx.enableAndSignIn(a, email);
      const sb = await fx.enableAndSignIn(b, email);
      expect(await sa.memory.grantConsent(sa.ctx, sa.identity!, version)).toBe(
        true,
      );
      expect(await sb.memory.grantConsent(sb.ctx, sb.identity!, version)).toBe(
        true,
      );
      for (const [ctx, identity] of [
        [sa.ctx, sb.identity!],
        [sb.ctx, sa.identity!],
      ] as const) {
        expect(await sa.memory.view(ctx, identity, slug)).toBeNull();
        expect(
          await sa.memory.take(ctx, identity, {
            eventSlug: slug,
            driver: ['firstName'],
          }),
        ).toBeNull();
      }
      expect(
        await sa.memory.take(sa.ctx, sa.identity!, {
          eventSlug: slug,
          driver: ['firstName'],
        }),
      ).toMatchObject({ driver: { firstName: 'Alice' } });
      expect(
        await sb.memory.take(sb.ctx, sb.identity!, {
          eventSlug: slug,
          driver: ['firstName'],
        }),
      ).toMatchObject({ driver: { firstName: 'Bob' } });
    });

    it('treats a shared address neutrally and independently in each organization', async () => {
      const fx = f();
      const a = await fx.tenant('SharedA');
      const b = await fx.tenant('SharedB');
      await fx.registration(a, { email, firstName: 'Parent' });
      await fx.registration(a, { email, firstName: 'Child' });
      await fx.registration(b, { email, firstName: 'Unique' });
      const sa = await fx.enableAndSignIn(a, email);
      const sb = await fx.enableAndSignIn(b, email);
      expect(sa.identity).not.toBeNull();
      expect(await sa.memory.grantConsent(sa.ctx, sa.identity!, version)).toBe(
        false,
      );
      expect(await sa.memory.view(sa.ctx, sa.identity!, slug)).toMatchObject({
        consent: { granted: false },
        offer: null,
      });
      expect(
        await sa.memory.take(sa.ctx, sa.identity!, {
          eventSlug: slug,
          driver: ['firstName'],
        }),
      ).toBeNull();
      expect(await sb.memory.grantConsent(sb.ctx, sb.identity!, version)).toBe(
        true,
      );
      expect(
        await sb.memory.take(sb.ctx, sb.identity!, {
          eventSlug: slug,
          driver: ['firstName'],
        }),
      ).toMatchObject({ driver: { firstName: 'Unique' } });
      const stored = await handle.db
        .select()
        .from(participantMemoryProfiles)
        .where(eq(participantMemoryProfiles.organizationId, a.org.id));
      expect(stored).toEqual([]);
    });

    it.each(['organization', 'participant'] as const)(
      'does not stall or roll back verification under a held %s memory lock',
      async (kind) => {
        const fx = f();
        const t = await fx.tenant('Locked-' + kind);
        await fx.registration(t, { email });
        const s = await fx.enableAndSignIn(t, email);
        expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
          true,
        );
        const next = await fx.registration(t, {
          email,
          verified: false,
          make: 'Audi',
        });
        const [before] = await handle.db
          .select()
          .from(participantMemoryConsents)
          .where(eq(participantMemoryConsents.organizationId, t.org.id));
        const blocker = await handle.pool.connect();
        let watchdog: ReturnType<typeof setTimeout> | undefined;
        try {
          await blocker.query('begin');
          const lock =
            kind === 'organization'
              ? 'nennbox.participant-memory.org:' + t.org.id
              : 'nennbox.participant-memory:' + t.org.id + ':' + email;
          await blocker.query(
            'select pg_advisory_xact_lock(hashtextextended($1, 0))',
            [lock],
          );
          // An implementation without the hook timeout must fail the timing assertion,
          // not deadlock the test process or retain a connection indefinitely.
          watchdog = setTimeout(() => {
            void blocker.query('rollback');
          }, 2_000);
          const start = Date.now();
          await handle.db.transaction(async (tx) => {
            await tx.execute(sql`set local lock_timeout = '4s'`);
            await tx
              .update(entries)
              .set({ verificationStatus: 'verified' })
              .where(eq(entries.id, next.entry.id));
            await refreshParticipantMemoryForGroup(tx, t.org.id, next.group.id);
            const timeout = await tx.execute<{ value: string }>(
              sql`select current_setting('lock_timeout') as value`,
            );
            expect(timeout.rows[0]!.value).toBe('4s');
            const usable = await tx.execute<{ value: number }>(
              sql`select 1 as value`,
            );
            expect(usable.rows[0]!.value).toBe(1);
          });
          expect(Date.now() - start).toBeLessThan(1_500);
          const [verified] = await handle.db
            .select()
            .from(entries)
            .where(eq(entries.id, next.entry.id));
          expect(verified!.verificationStatus).toBe('verified');
          const [after] = await handle.db
            .select()
            .from(participantMemoryConsents)
            .where(eq(participantMemoryConsents.organizationId, t.org.id));
          expect(after!.lastUsedAt).toEqual(before!.lastUsedAt);
        } finally {
          if (watchdog) clearTimeout(watchdog);
          await blocker.query('rollback');
          blocker.release();
        }
        // Missing one convenience refresh does not prevent a later refresh.
        await handle.db.transaction((tx) =>
          refreshParticipantMemoryForGroup(tx, t.org.id, next.group.id),
        );
        expect(
          (await s.memory.view(s.ctx, s.identity!, slug))!.offer!.vehicles.map(
            (v) => v.label,
          ),
        ).toContain('Audi 911 1973');
      },
      15_000,
    );

    it('restores the parent lock_timeout on success and all non-error early returns', async () => {
      const fx = f();
      const t = await fx.tenant('RestoreTimeout');
      const reg = await fx.registration(t, { email });
      const s = await fx.enableAndSignIn(t, email);
      expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
        true,
      );
      const disabled = await fx.tenant('DisabledTimeout');
      for (const [org, group] of [
        [t.org.id, reg.group.id],
        [t.org.id, crypto.randomUUID()],
        [disabled.org.id, crypto.randomUUID()],
      ] as const) {
        await handle.db.transaction(async (tx) => {
          await tx.execute(sql`set local lock_timeout = '4s'`);
          await refreshParticipantMemoryForGroup(tx, org, group);
          const timeout = await tx.execute<{ value: string }>(
            sql`select current_setting('lock_timeout') as value`,
          );
          expect(timeout.rows[0]!.value).toBe('4s');
        });
      }
      expect(
        await s.memory.session(publicContext(t.org.id), s.session!),
      ).not.toBeNull();
    });
  },
);
