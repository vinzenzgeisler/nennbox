import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from './personal-link-token.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

/** Review finding P1-1 (PR #306): attempts count atomically, codes are limited per session. */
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
    const lastCode = async () =>
      (
        await pool.query(
          "SELECT variables->>'code' AS code FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-stepup' ORDER BY created_at DESC LIMIT 1",
          [s.org.id],
        )
      ).rows[0]!.code as string;
    const attempts = async () =>
      Number(
        (
          await pool.query(
            'SELECT max(attempts)::int AS n FROM participant_step_up_code WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows[0]!.n,
      );
    return { s, pool, token, portal, mails, lastCode, attempts };
  };
  const wrongCodes = (right: string, n: number) =>
    Array.from({ length: n }, (_, i) =>
      String((Number(right) + i + 1) % 1_000_000).padStart(6, '0'),
    );

  it('five parallel wrong guesses count five attempts, and the right code then fails', async () => {
    const { s, pool, token, portal, lastCode, attempts } =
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
    const { s, pool, token, portal, mails } = await setup('p-su-requests');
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
      // The window slides: old requests stop counting after 15 minutes.
      await pool.query(
        "UPDATE participant_step_up_code SET created_at=now()-interval '16 minutes' WHERE organization_id=$1",
        [s.org.id],
      );
      expect(await portal.requestStepUp(s.ctx, token, 'de')).toBe(true);
      expect(await mails()).toBe(4);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});
