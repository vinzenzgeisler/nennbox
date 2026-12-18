import { describe, expect, it } from 'vitest';
import { createEventRetentionRepository } from '../../event-retention.js';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
import {
  stepUpCodeOf,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();

/** Code guesses and mail requests remain bounded even across concurrent sessions. */
describe.skipIf(!url)('step-up code limits (#291)', () => {
  const setup = async (label: string) => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, label);
    await s.addEntry('ok-1');
    await pool.query(
      "UPDATE registration_group SET contact_email='erika@example.test' WHERE id=$1",
      [s.group.id],
    );
    const token = 'e'.repeat(43);
    await pool.query(
      "INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,source) VALUES($1,$2,$3,$4,now()+interval '1 hour','mail-link')",
      [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
    );
    const portal = createDriverPortalRepository(
      db,
      async () => 'https://example.test',
    );
    const mails = async () =>
      Number(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-stepup'",
            [s.org.id],
          )
        ).rows[0]!.n,
      );
    const lastCode = () => stepUpCodeOf(pool, s.org.id);
    const attempts = async () =>
      Number(
        (
          await pool.query(
            'SELECT max(attempts)::int AS n FROM participant_step_up_code WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows[0]!.n,
      );
    const failedAudits = () =>
      pool.query(
        "SELECT * FROM driver_portal_audit_event WHERE organization_id=$1 AND action='step-up-fail'",
        [s.org.id],
      );
    return {
      db,
      s,
      pool,
      token,
      portal,
      mails,
      lastCode,
      attempts,
      failedAudits,
    };
  };
  const wrongCodes = (right: string, n: number) =>
    Array.from({ length: n }, (_, i) =>
      String((Number(right) + i + 1) % 1_000_000).padStart(6, '0'),
    );

  it('five parallel wrong guesses count five attempts, and the right code then fails', async () => {
    const { s, pool, token, portal, lastCode, attempts, failedAudits } =
      await setup('p-su-race');
    try {
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(true);
      const code = await lastCode();
      // The old read-modify-write let parallel guesses overwrite each other's
      // increment, so a swarm of requests got far more than five tries.
      const results = await Promise.all(
        wrongCodes(code, 12).map((guess) =>
          portal.confirmStepUp(s.ctx, token, guess),
        ),
      );
      expect(results.every((ok) => !ok)).toBe(true);
      expect(await attempts()).toBe(5);
      expect(await portal.confirmStepUp(s.ctx, token, code)).toBe(false);
      expect(await attempts()).toBe(5);
      const audits = (await failedAudits()).rows;
      expect(audits).toHaveLength(5);
      for (const audit of audits) {
        expect(audit.registration_group_id).toBe(s.group.id);
        expect(audit.session_id).toBeTruthy();
      }
      expect(JSON.stringify(audits)).not.toContain(code);
      for (const guess of wrongCodes(code, 12))
        expect(JSON.stringify(audits)).not.toContain(guess);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('five sequential wrong guesses lock the code out, the sixth try with the right code fails', async () => {
    const { s, pool, token, portal, lastCode } = await setup('p-su-lock');
    try {
      await portal.requestStepUp(s.ctx, token, 'de');
      const code = await lastCode();
      for (const guess of wrongCodes(code, 5))
        expect(await portal.confirmStepUp(s.ctx, token, guess)).toBe(false);
      expect(await portal.confirmStepUp(s.ctx, token, code)).toBe(false);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('two parallel confirmations with the right code open the window only once', async () => {
    const { s, pool, token, portal, lastCode } = await setup('p-su-once');
    try {
      await portal.requestStepUp(s.ctx, token, 'de');
      const code = await lastCode();
      const results = await Promise.all([
        portal.confirmStepUp(s.ctx, token, code),
        portal.confirmStepUp(s.ctx, token, code),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('a session gets at most three codes in 15 minutes, however many requests come in', async () => {
    const { db, s, pool, token, portal, mails } = await setup('p-su-requests');
    try {
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          portal.requestStepUp(s.ctx, token, 'de'),
        ),
      );
      expect(results.filter(Boolean)).toHaveLength(3);
      expect(await mails()).toBe(3);
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(false);
      expect(await mails()).toBe(3);
      // Simulate minute 11 in the database, then execute real credential cleanup.
      await pool.query(
        "UPDATE participant_step_up_code SET created_at=now()-interval '11 minutes', expires_at=now()-interval '1 minute' WHERE organization_id=$1",
        [s.org.id],
      );
      await pool.query(
        "UPDATE driver_portal_audit_event SET occurred_at=now()-interval '11 minutes' WHERE organization_id=$1 AND action='step-up-request'",
        [s.org.id],
      );
      await createEventRetentionRepository(db).cleanupParticipantAccess(s.ctx);
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM participant_step_up_code WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows[0].n,
      ).toBe(0);
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(false);
      expect(await mails()).toBe(3);
      // The durable request window, not code retention, refills at minute 15.
      await pool.query(
        "UPDATE driver_portal_audit_event SET occurred_at=now()-interval '16 minutes' WHERE organization_id=$1 AND action='step-up-request'",
        [s.org.id],
      );
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(true);
      expect(await mails()).toBe(4);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('caps concurrent requests across sessions at six per group per hour, then refills', async () => {
    const { s, pool, token, portal, mails } = await setup('p-su-group');
    try {
      const tokens = [
        token,
        ...Array.from({ length: 11 }, (_, i) => String(i).padStart(43, 'g')),
      ];
      for (const other of tokens.slice(1))
        await pool.query(
          "INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,source) VALUES($1,$2,$3,$4,now()+interval '1 hour','mail-link')",
          [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(other)],
        );
      const results = await Promise.all(
        tokens.map((session) => portal.requestStepUp(s.ctx, session, 'de')),
      );
      expect(results.filter(Boolean)).toHaveLength(6);
      expect(await mails()).toBe(6);
      // Neither a new session nor aging/deleting code rows refills the mail budget.
      await pool.query(
        "UPDATE participant_step_up_code SET created_at=now()-interval '16 minutes' WHERE organization_id=$1",
        [s.org.id],
      );
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(false);
      const audits = await pool.query(
        "SELECT count(*)::int AS n FROM driver_portal_audit_event WHERE organization_id=$1 AND action='step-up-request'",
        [s.org.id],
      );
      expect(audits.rows[0].n).toBe(6);
      await pool.query(
        "UPDATE driver_portal_audit_event SET occurred_at=now()-interval '61 minutes' WHERE organization_id=$1 AND action='step-up-request'",
        [s.org.id],
      );
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(true);
      expect(await mails()).toBe(7);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});
