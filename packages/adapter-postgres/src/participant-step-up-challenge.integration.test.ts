import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import {
  stepUpCodeOf,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();

/** Owner decision 10.12. (PR #306): a security question replaces the mail code as the default step-up. */
describe.skipIf(!url)('step-up security question (#291)', () => {
  const setup = async (
    label: string,
    reference: { postalCode: string | null; dateOfBirth: string | null } = {
      postalCode: '70173',
      dateOfBirth: '1987-05-04',
    },
  ) => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, label);
    const entryId = await s.addEntry('ok-1');
    await pool.query(
      'UPDATE event SET registration_form_config=$2 WHERE id=$1',
      [
        s.event.id,
        JSON.stringify({
          fields: {
            bloodGroup: { state: 'optional' },
            dateOfBirth: { state: 'optional' },
            street: { state: 'optional' },
            postalCode: { state: 'optional' },
            city: { state: 'optional' },
          },
        }),
      ],
    );
    await pool.query(
      "UPDATE registration_group SET contact_email='erika@example.test', blood_group='A+', street='Rennweg 1', postal_code=$2, city='Stuttgart' WHERE id=$1",
      [s.group.id, reference.postalCode],
    );
    await pool.query(
      'UPDATE person SET date_of_birth=$2 WHERE id=(SELECT person_id FROM registration_group WHERE id=$1)',
      [s.group.id, reference.dateOfBirth],
    );
    const session = async (token: string, erasureOnly = false) =>
      pool.query(
        `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,source,health_erasure_only)
         VALUES($1,$2,$3,$4,now()+interval '1 hour','mail-link',$5)`,
        [
          s.org.id,
          s.event.id,
          s.group.id,
          hashPersonalLinkToken(token),
          erasureOnly,
        ],
      );
    const portal = createDriverPortalRepository(
      db,
      async () => 'https://example.test',
    );
    const stepUpUntil = async (token: string) =>
      (
        await pool.query(
          'SELECT step_up_expires_at AS at FROM driver_portal_session WHERE token_hash=$1',
          [hashPersonalLinkToken(token)],
        )
      ).rows[0]!.at as Date | null;
    const audit = async (action: string) =>
      Number(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM driver_portal_audit_event WHERE organization_id=$1 AND action=$2',
            [s.org.id, action],
          )
        ).rows[0]!.n,
      );
    return { s, pool, entryId, session, portal, stepUpUntil, audit };
  };
  const hours = (until: Date | null) =>
    until ? (until.getTime() - Date.now()) / 3_600_000 : null;

  it('asks for the postal code of the address and opens a 24-hour window for the right answer', async () => {
    const { s, pool, session, portal, stepUpUntil, audit } =
      await setup('p-ch-right');
    try {
      const token = 'a'.repeat(43);
      await session(token);
      const before = (await portal.view(s.ctx, token))!;
      expect(before.stepUpLocked).toBe(true);
      expect(before.stepUpChallenge).toEqual({
        kind: 'postalCode',
        attemptsLeft: 5,
      });
      expect(await portal.confirmStepUpAnswer(s.ctx, token, '70173')).toEqual({
        confirmed: true,
        attemptsLeft: 5,
      });
      const window = hours(await stepUpUntil(token))!;
      expect(window).toBeGreaterThan(23.9);
      expect(window).toBeLessThanOrEqual(24);
      const after = (await portal.view(s.ctx, token))!;
      expect(after.stepUpLocked).toBe(false);
      expect(after.stepUpChallenge).toBeNull();
      expect(after.entries[0]!.values).toMatchObject({
        postalCode: '70173',
        street: 'Rennweg 1',
        dateOfBirth: '1987-05-04',
      });
      expect(await audit('challenge-confirm')).toBe(1);
      expect(await audit('challenge-fail')).toBe(0);
      // Not a mail: no code was requested on this way.
      expect(await audit('step-up-request')).toBe(0);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('compares normalized (spaces, case) and the same form for a wrong answer, whatever was off', async () => {
    const { s, pool, session, portal } = await setup('p-ch-normal', {
      postalCode: 'SW1A 1AA',
      dateOfBirth: '1987-05-04',
    });
    try {
      const wrong = 'b'.repeat(43);
      const right = 'c'.repeat(43);
      await session(wrong);
      await session(right);
      // Reference and wrong guesses answer with the very same shape: no hint
      // whether length, digits or the whole value was off.
      const answers = await Promise.all(
        ['70173', 'sw1a 1ab', '', 'SW1A'].map((a) =>
          portal.confirmStepUpAnswer(s.ctx, wrong, a || ' '),
        ),
      );
      expect(answers.map((a) => Object.keys(a).sort())).toEqual(
        answers.map(() => ['attemptsLeft', 'confirmed']),
      );
      expect(answers.every((a) => a.confirmed === false)).toBe(true);
      expect(
        await portal.confirmStepUpAnswer(s.ctx, right, '  sw1a1aa '),
      ).toMatchObject({ confirmed: true });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('asks for the birth date when no address is on record, in ISO or German form', async () => {
    const { s, pool, session, portal } = await setup('p-ch-dob', {
      postalCode: ' ',
      dateOfBirth: '1987-05-04',
    });
    try {
      const token = 'd'.repeat(43);
      await session(token);
      expect((await portal.view(s.ctx, token))!.stepUpChallenge).toEqual({
        kind: 'dateOfBirth',
        attemptsLeft: 5,
      });
      expect(
        await portal.confirmStepUpAnswer(s.ctx, token, '1987-05-03'),
      ).toMatchObject({ confirmed: false, attemptsLeft: 4 });
      // The postal code answer is not accepted in its place.
      expect(
        await portal.confirmStepUpAnswer(s.ctx, token, '70173'),
      ).toMatchObject({ confirmed: false, attemptsLeft: 3 });
      expect(
        await portal.confirmStepUpAnswer(s.ctx, token, '4.5.1987'),
      ).toMatchObject({ confirmed: true });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('keeps the mail code when neither address nor birth date is on record', async () => {
    const { s, pool, session, portal, stepUpUntil } = await setup('p-ch-none', {
      postalCode: null,
      dateOfBirth: null,
    });
    try {
      const token = 'e'.repeat(43);
      await session(token);
      expect((await portal.view(s.ctx, token))!.stepUpChallenge).toEqual({
        kind: 'code',
        attemptsLeft: 0,
      });
      expect(await portal.confirmStepUpAnswer(s.ctx, token, '')).toMatchObject({
        confirmed: false,
      });
      expect(await portal.confirmStepUpAnswer(s.ctx, token, ' ')).toMatchObject(
        { confirmed: false },
      );
      expect(await stepUpUntil(token)).toBeNull();
      // The code way still works.
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(true);
      expect(
        await portal.confirmStepUp(
          s.ctx,
          token,
          await stepUpCodeOf(pool, s.org.id),
        ),
      ).toBe(true);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('allows five wrong answers per session even in parallel, then only the mail code is left', async () => {
    const { s, pool, session, portal, stepUpUntil, audit } =
      await setup('p-ch-lock');
    try {
      const token = 'f'.repeat(43);
      await session(token);
      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          portal.confirmStepUpAnswer(s.ctx, token, `9000${i}`),
        ),
      );
      expect(results.every((r) => !r.confirmed)).toBe(true);
      expect(
        (
          await pool.query(
            'SELECT challenge_attempts AS n FROM driver_portal_session WHERE token_hash=$1',
            [hashPersonalLinkToken(token)],
          )
        ).rows[0]!.n,
      ).toBe(5);
      expect(await audit('challenge-fail')).toBe(5);
      // Used up: the right answer no longer opens anything, the view offers the code.
      expect(await portal.confirmStepUpAnswer(s.ctx, token, '70173')).toEqual({
        confirmed: false,
        attemptsLeft: 0,
      });
      expect(await stepUpUntil(token)).toBeNull();
      expect((await portal.view(s.ctx, token))!.stepUpChallenge).toEqual({
        kind: 'code',
        attemptsLeft: 0,
      });
      // The mailed code stays available and lifts the lock.
      await portal.requestStepUp(s.ctx, token, 'de');
      expect(
        await portal.confirmStepUp(
          s.ctx,
          token,
          await stepUpCodeOf(pool, s.org.id),
        ),
      ).toBe(true);
      expect((await portal.view(s.ctx, token))!.stepUpLocked).toBe(false);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('caps wrong answers per group across sessions, so fresh sessions of one link do not reset the guessing', async () => {
    const { s, pool, session, portal, audit } = await setup('p-ch-group');
    try {
      const tokens = ['1', '2', '3', '4'].map((c) => c.repeat(43));
      for (const token of tokens) await session(token);
      for (const token of tokens)
        for (let i = 0; i < 5; i++)
          await portal.confirmStepUpAnswer(s.ctx, token, `1000${i}`);
      // Three sessions used five each; the fourth is stopped at the group cap.
      expect(await audit('challenge-fail')).toBe(15);
      expect(
        await portal.confirmStepUpAnswer(s.ctx, tokens[3]!, '70173'),
      ).toEqual({ confirmed: false, attemptsLeft: 0 });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('locks the question hard after fifteen wrong answers: no refill with time, one info mail, only a redeemed mail code opens it again', async () => {
    const { s, pool, session, portal, audit } = await setup('p-ch-hard');
    try {
      const tokens = ['1', '2', '3', '4'].map((c) => c.repeat(43));
      for (const token of tokens) await session(token);
      for (const token of tokens.slice(0, 3))
        for (let i = 0; i < 5; i++)
          await portal.confirmStepUpAnswer(s.ctx, token, `1000${i}`);
      expect(await audit('challenge-fail')).toBe(15);
      expect(await audit('challenge-lock')).toBe(1);
      const notices = async () =>
        (
          await pool.query(
            "SELECT recipient, variables, idempotency_key FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-challenge-lock'",
            [s.org.id],
          )
        ).rows;
      const [notice] = await notices();
      expect(await notices()).toHaveLength(1);
      expect(notice!.recipient).toBe('erika@example.test');
      expect(notice!.idempotency_key).toMatch(/^driver-portal-challenge-lock:/);
      // No answer, no reference value and no bearer token in the notice.
      expect(JSON.stringify(notice!.variables)).not.toMatch(
        /70173|1987|Rennweg|1000\d|#token=/,
      );
      // Days later nothing refills: the right answer is still refused.
      await pool.query(
        "UPDATE driver_portal_audit_event SET occurred_at = occurred_at - interval '3 days' WHERE organization_id=$1",
        [s.org.id],
      );
      expect(
        await portal.confirmStepUpAnswer(s.ctx, tokens[3]!, '70173'),
      ).toEqual({ confirmed: false, attemptsLeft: 0 });
      expect((await portal.view(s.ctx, tokens[3]!))!.stepUpChallenge).toEqual({
        kind: 'code',
        attemptsLeft: 0,
      });
      expect(await notices()).toHaveLength(1);
      expect(await audit('challenge-lock')).toBe(1);
      // A redeemed mail code starts a new count.
      await portal.requestStepUp(s.ctx, tokens[3]!, 'de');
      expect(
        await portal.confirmStepUp(
          s.ctx,
          tokens[3]!,
          await stepUpCodeOf(pool, s.org.id),
        ),
      ).toBe(true);
      expect((await portal.view(s.ctx, tokens[3]!))!.stepUpLocked).toBe(false);
      // The group count starts over: a fresh session is asked again.
      const fresh = '7'.repeat(43);
      await session(fresh);
      expect((await portal.view(s.ctx, fresh))!.stepUpChallenge).toEqual({
        kind: 'postalCode',
        attemptsLeft: 5,
      });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('keeps archived questions blocked but permits mailbox proof only for health erasure', async () => {
    const { s, pool, entryId, session, portal, audit, stepUpUntil } =
      await setup('p-ch-archived');
    let restore: (() => Promise<void>) | undefined;
    try {
      const token = '8'.repeat(43);
      await session(token);
      const other = '9'.repeat(43);
      await session(other);
      const status = (
        await pool.query('SELECT status FROM event WHERE id=$1', [s.event.id])
      ).rows[0]!.status as string;
      restore = async () => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('app.event_maintenance','on',true)",
          );
          await client.query('UPDATE event SET status=$2 WHERE id=$1', [
            s.event.id,
            status,
          ]);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      await pool.query("UPDATE event SET status='archived' WHERE id=$1", [
        s.event.id,
      ]);
      expect((await portal.view(s.ctx, token))!.stepUpChallenge).toEqual({
        kind: 'code',
        attemptsLeft: 0,
      });
      expect(await portal.confirmStepUpAnswer(s.ctx, token, '70173')).toEqual({
        confirmed: false,
        attemptsLeft: 0,
      });
      expect(await portal.confirmStepUpAnswer(s.ctx, token, '99999')).toEqual({
        confirmed: false,
        attemptsLeft: 0,
      });
      expect(await portal.deleteHealthData(s.ctx, token, entryId)).toBe(
        'step_up_required',
      );
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(true);
      expect(await portal.confirmStepUp(s.ctx, token, 'wrong')).toBe(false);
      expect(await portal.deleteHealthData(s.ctx, token, entryId)).toBe(
        'step_up_required',
      );
      expect(
        await portal.confirmStepUp(
          s.ctx,
          token,
          await stepUpCodeOf(pool, s.org.id),
        ),
      ).toBe(true);
      // Archive confirmation is not a general session unlock.
      expect(await stepUpUntil(token)).toBeNull();
      expect((await portal.view(s.ctx, token))!.stepUpLocked).toBe(true);
      await expect(
        portal.submitChanges(s.ctx, token, entryId, { phone: '789' }),
      ).rejects.toThrow();
      // Another live session of the same group cannot borrow the proof.
      expect(await portal.deleteHealthData(s.ctx, other, entryId)).toBe(
        'step_up_required',
      );
      expect(await portal.deleteHealthData(s.ctx, token, entryId)).toBe(true);
      expect(
        (
          await pool.query(
            'SELECT blood_group FROM registration_group WHERE id=$1',
            [s.group.id],
          )
        ).rows[0]!.blood_group,
      ).toBeNull();
      const maintenance = await pool.connect();
      try {
        await maintenance.query('BEGIN');
        await maintenance.query(
          "SELECT set_config('app.event_maintenance','on',true)",
        );
        await maintenance.query(
          "UPDATE driver_portal_audit_event SET occurred_at=now()-interval '16 minutes' WHERE organization_id=$1 AND action='step-up-confirm'",
          [s.org.id],
        );
        await maintenance.query('COMMIT');
      } finally {
        maintenance.release();
      }
      expect(await portal.deleteHealthData(s.ctx, token, entryId)).toBe(
        'step_up_required',
      );
      const count = async (sql: string) =>
        Number((await pool.query(sql, [s.org.id])).rows[0]!.n);
      expect(
        await count(
          "SELECT count(*)::int AS n FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-stepup'",
        ),
      ).toBe(1);
      expect(
        await count(
          'SELECT count(*)::int AS n FROM participant_step_up_code WHERE organization_id=$1',
        ),
      ).toBe(1);
      expect(
        await count(
          'SELECT coalesce(sum(challenge_attempts),0)::int AS n FROM driver_portal_session WHERE organization_id=$1',
        ),
      ).toBe(0);
      expect(await audit('challenge-fail')).toBe(0);
    } finally {
      await restore?.();
      await s.cleanup();
      await pool.end();
    }
  });

  it('keeps the 24-hour window when a mail code confirms later, and does not outlive it', async () => {
    const { s, pool, session, portal, stepUpUntil } = await setup('p-ch-24h');
    try {
      const token = '5'.repeat(43);
      await session(token);
      await portal.confirmStepUpAnswer(s.ctx, token, '70173');
      await portal.requestStepUp(s.ctx, token, 'de');
      await portal.confirmStepUp(
        s.ctx,
        token,
        await stepUpCodeOf(pool, s.org.id),
      );
      // The 15-minute code window must not cut the 24 hours short.
      expect(hours(await stepUpUntil(token))!).toBeGreaterThan(23.9);
      await pool.query(
        "UPDATE driver_portal_session SET step_up_expires_at=now()-interval '1 second' WHERE token_hash=$1",
        [hashPersonalLinkToken(token)],
      );
      const expired = (await portal.view(s.ctx, token))!;
      expect(expired.stepUpLocked).toBe(true);
      expect(JSON.stringify(expired)).not.toMatch(/70173|Rennweg|1987/);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('never asks erasure-only sessions', async () => {
    const { s, pool, session, portal, stepUpUntil } = await setup('p-ch-erase');
    try {
      const token = '6'.repeat(43);
      await session(token, true);
      expect(await portal.confirmStepUpAnswer(s.ctx, token, '70173')).toEqual({
        confirmed: false,
        attemptsLeft: 0,
      });
      expect(await stepUpUntil(token)).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('binds the question to the person whose data is shown: a co-driver’s postal code or birth date opens nothing', async () => {
    const { s, pool, entryId, session, portal, stepUpUntil } =
      await setup('p-ch-person');
    try {
      await pool.query(
        `INSERT INTO entry_passenger(organization_id,event_id,entry_id,first_name,last_name,date_of_birth,postal_code,street,city,source,created_by)
         VALUES($1,$2,$3,'Bea','Beifahrer','1990-01-02','80331','Marienplatz 1','München','registration','test')`,
        [s.org.id, s.event.id, entryId],
      );
      const token = '7'.repeat(43);
      await session(token);
      for (const answer of ['80331', '1990-01-02', '2.1.1990'])
        expect(
          await portal.confirmStepUpAnswer(s.ctx, token, answer),
        ).toMatchObject({ confirmed: false });
      expect(await stepUpUntil(token)).toBeNull();
      // Only a successful driver step-up permits the names needed for live
      // distinct-person validation; passenger contact and birth data stay private.
      expect((await portal.view(s.ctx, token))?.entries[0]).not.toHaveProperty(
        'passengers',
      );
      expect(
        await portal.confirmStepUpAnswer(s.ctx, token, '70173'),
      ).toMatchObject({ confirmed: true });
      const view = await portal.view(s.ctx, token);
      expect(view?.entries[0]?.passengers).toEqual([
        { firstName: 'Bea', lastName: 'Beifahrer' },
      ]);
      expect(JSON.stringify(view)).not.toMatch(/80331|Marienplatz|1990-01-02/);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('keeps the audit free of answers and reference values', async () => {
    const { s, pool, session, portal } = await setup('p-ch-audit');
    try {
      const token = '8'.repeat(43);
      await session(token);
      await portal.confirmStepUpAnswer(s.ctx, token, '12345');
      await portal.confirmStepUpAnswer(s.ctx, token, '70173');
      const rows = (
        await pool.query(
          'SELECT * FROM driver_portal_audit_event WHERE organization_id=$1',
          [s.org.id],
        )
      ).rows;
      expect(rows.map((r) => r.action).sort()).toEqual([
        'challenge-confirm',
        'challenge-fail',
      ]);
      expect(JSON.stringify(rows)).not.toMatch(/12345|70173/);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});
