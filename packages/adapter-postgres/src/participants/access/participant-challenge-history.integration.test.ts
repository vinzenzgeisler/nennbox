import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { createEntryRepository } from '../../index.js';
import { eraseEventParticipants } from '../../event-retention-erase.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
import { loadChallengeHistory } from './participant-challenge-history.js';
import {
  stepUpCodeOf,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();

/** #321: the office sees failed security questions in the entry history, summarised and without content. */
describe.skipIf(!url)(
  'security question failures in the office history',
  () => {
    const setup = async (label: string) => {
      const { db, pool } = await createDatabase(url!);
      const s = await seedPaths(db, pool, label);
      const entryId = await s.addEntry('ok-1');
      await pool.query(
        "UPDATE registration_group SET contact_email='erika@example.test', street='Rennweg 1', postal_code='70173', city='Stuttgart' WHERE id=$1",
        [s.group.id],
      );
      const session = async (token: string) =>
        pool.query(
          `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,source)
         VALUES($1,$2,$3,$4,now()+interval '1 hour','mail-link')`,
          [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
        );
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      const entry = async () =>
        (await createEntryRepository(db).getById(s.ctx, entryId))!;
      return { s, db, pool, entryId, session, portal, entry };
    };
    type Item = {
      label: string;
      occurredAt: string;
      count?: number;
      endedAt?: string;
    };
    const challengeItems = (entry: { adminHistory?: Item[] }): Item[] =>
      (entry.adminHistory ?? []).filter((item) =>
        item.label.startsWith('portal_challenge_'),
      );

    it('summarises wrong answers of one session into one entry, without answer, address or device', async () => {
      const { s, pool, session, portal, entry } = await setup('c-hist-sum');
      try {
        const token = 'a'.repeat(43);
        await session(token);
        for (const answer of ['99111', '99222', '99333'])
          await portal.confirmStepUpAnswer(s.ctx, token, answer);
        const loaded = await entry();
        const items = challengeItems(loaded);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
          kind: 'entry',
          label: 'portal_challenge_failed',
          actor: 'driver-portal',
          count: 3,
          detail: '',
        });
        expect(new Date(items[0]!.endedAt!).getTime()).toBeGreaterThanOrEqual(
          new Date(items[0]!.occurredAt).getTime(),
        );
        // The typed answer, the reference value and any client trace never reach the office.
        const wire = JSON.stringify({
          history: loaded.adminHistory,
          details: loaded.adminDetails,
        });
        expect(wire).not.toMatch(/99111|99222|99333/);
        expect(wire).not.toMatch(/"(ip|ipAddress|userAgent|device|answer)"/i);
        expect(loaded.adminDetails?.challengeLock).toBeUndefined();
        // Nothing is stored: the audit table has no column that could hold any of it.
        const columns = (
          await pool.query(
            "SELECT column_name FROM information_schema.columns WHERE table_name='driver_portal_audit_event' ORDER BY column_name",
          )
        ).rows.map((row) => row.column_name);
        expect(columns).toEqual([
          'action',
          'actor',
          'event_id',
          'id',
          'occurred_at',
          'organization_id',
          'registration_group_id',
          'session_id',
        ]);
        const stored = JSON.stringify(
          (
            await pool.query(
              'SELECT * FROM driver_portal_audit_event WHERE organization_id=$1',
              [s.org.id],
            )
          ).rows,
        );
        expect(stored).not.toMatch(/99111|99222|99333|70173|Rennweg/);
        const sessionRow = JSON.stringify(
          (
            await pool.query(
              'SELECT * FROM driver_portal_session WHERE organization_id=$1',
              [s.org.id],
            )
          ).rows,
        );
        expect(sessionRow).not.toMatch(/99111|99222|99333/);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('separates sessions and time windows', async () => {
      const { s, pool, session, portal, entry } = await setup('c-hist-win');
      try {
        const first = 'b'.repeat(43);
        const second = 'c'.repeat(43);
        await session(first);
        await session(second);
        await portal.confirmStepUpAnswer(s.ctx, first, '90001');
        await portal.confirmStepUpAnswer(s.ctx, first, '90002');
        await portal.confirmStepUpAnswer(s.ctx, second, '90003');
        expect(challengeItems(await entry()).map((item) => item.count)).toEqual(
          [2, 1],
        );
        // A pause of more than half an hour starts a new window of the same session.
        await pool.query(
          "UPDATE driver_portal_audit_event SET occurred_at = occurred_at - interval '2 hours' WHERE organization_id=$1 AND session_id=(SELECT id FROM driver_portal_session WHERE token_hash=$2)",
          [s.org.id, hashPersonalLinkToken(first)],
        );
        await portal.confirmStepUpAnswer(s.ctx, first, '90004');
        expect(
          challengeItems(await entry())
            .map((item) => item.count)
            .sort(),
        ).toEqual([1, 1, 2]);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('shows the lock until the participant redeems the mail code, and keeps the history', async () => {
      const { s, pool, session, portal, entry } = await setup('c-hist-lock');
      try {
        const tokens = ['1', '2', '3'].map((c) => c.repeat(43));
        for (const token of tokens) {
          await session(token);
          for (let i = 0; i < 5; i++)
            await portal.confirmStepUpAnswer(s.ctx, token, `1000${i}`);
        }
        const locked = await entry();
        expect(locked.adminDetails?.challengeLock?.lockedAt).toEqual(
          expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
        );
        expect(
          challengeItems(locked).map((item) => [item.label, item.count]),
        ).toEqual(
          expect.arrayContaining([
            ['portal_challenge_failed', 5],
            ['portal_challenge_locked', 15],
          ]),
        );
        await portal.requestStepUp(s.ctx, tokens[0]!, 'de');
        expect(
          await portal.confirmStepUp(
            s.ctx,
            tokens[0]!,
            await stepUpCodeOf(pool, s.org.id),
          ),
        ).toBe(true);
        const open = await entry();
        expect(open.adminDetails?.challengeLock).toBeUndefined();
        expect(challengeItems(open).length).toBeGreaterThanOrEqual(4);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('shows the same summary on both entries of one group, counted once', async () => {
      const { s, db, pool, session, portal, entry } = await setup('c-hist-two');
      try {
        const secondId = await s.addEntry('ok-1');
        const token = 'f'.repeat(43);
        await session(token);
        await portal.confirmStepUpAnswer(s.ctx, token, '91001');
        await portal.confirmStepUpAnswer(s.ctx, token, '91002');
        const second = (await createEntryRepository(db).getById(
          s.ctx,
          secondId,
        ))!;
        expect(challengeItems(await entry()).map((i) => i.count)).toEqual([2]);
        expect(challengeItems(second).map((i) => i.count)).toEqual([2]);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('ends the window at a right answer: 3 wrong, right, 2 wrong are two entries', async () => {
      const { s, pool, session, portal, entry } = await setup('c-hist-ok');
      try {
        const token = 'g'.repeat(43);
        await session(token);
        for (const answer of ['92001', '92002', '92003'])
          await portal.confirmStepUpAnswer(s.ctx, token, answer);
        expect(
          await portal.confirmStepUpAnswer(s.ctx, token, '70173'),
        ).toMatchObject({ confirmed: true });
        for (const answer of ['92004', '92005'])
          await portal.confirmStepUpAnswer(s.ctx, token, answer);
        expect(challengeItems(await entry()).map((i) => i.count)).toEqual([
          3, 2,
        ]);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('shows nothing of another tenant, and anonymization keeps the entries free of identities', async () => {
      const a = await setup('c-hist-a');
      const b = await setup('c-hist-b');
      try {
        await a.session('d'.repeat(43));
        await b.session('e'.repeat(43));
        await a.portal.confirmStepUpAnswer(a.s.ctx, 'd'.repeat(43), '90001');
        await b.portal.confirmStepUpAnswer(b.s.ctx, 'e'.repeat(43), '90002');
        await b.portal.confirmStepUpAnswer(b.s.ctx, 'e'.repeat(43), '90003');
        expect(
          challengeItems(await a.entry()).map((item) => item.count),
        ).toEqual([1]);
        // Another tenant's entry id yields nothing through this tenant's context.
        expect(
          (await loadChallengeHistory(a.db, a.s.ctx, [b.entryId])).items,
        ).toEqual([]);
        // Retention: the audit actor is anonymised, the summarised entries carry no identity.
        await a.db.transaction((tx) =>
          eraseEventParticipants(tx, a.s.org.id, a.s.event.id),
        );
        const { items } = await loadChallengeHistory(a.db, a.s.ctx, [
          a.entryId,
        ]);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ actor: 'driver-portal', count: 1 });
        expect(JSON.stringify(items)).not.toMatch(
          /erika|example\.test|Rennweg|70173|9000/,
        );
      } finally {
        await a.s.cleanup();
        await b.s.cleanup();
        await a.pool.end();
        await b.pool.end();
      }
    });
  },
);
