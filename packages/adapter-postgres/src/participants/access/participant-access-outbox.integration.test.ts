import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { configureParticipantAccessKey } from './participant-access-key.js';
import {
  mailTokenOf,
  stepUpCodeOf,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();

/** Review finding P1-2 (PR #306): no bearer token or code in the outbox, only a nonce. */
describe.skipIf(!url)('participant access in the mail outbox (#291)', () => {
  const setup = async (label: string) => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, label);
    await s.addEntry('ok-1');
    await pool.query(
      "UPDATE registration_group SET contact_email='erika@example.test' WHERE id=$1",
      [s.group.id],
    );
    await pool.query(
      "UPDATE entry SET verification_status='verified' WHERE registration_group_id=$1",
      [s.group.id],
    );
    const portal = createDriverPortalRepository(
      db,
      async () => 'https://example.test',
    );
    const outbox = async (templateKey: string) =>
      (
        await pool.query(
          'SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key=$2 ORDER BY created_at DESC',
          [s.org.id, templateKey],
        )
      ).rows.map((row) => row.variables as Record<string, string>);
    return { s, pool, portal, outbox };
  };

  it('stores the plain portal path and a nonce; the derived token redeems and only its hash is stored', async () => {
    const { s, pool, portal, outbox } = await setup('p-ob-link');
    try {
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const [vars] = await outbox('driver-portal-link');
      expect(vars!.linkUrl).toBe(`/events/${s.slug}/my-entry`);
      expect(vars!.accessNonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const token = await mailTokenOf(pool, s.org.id);
      // Neither the outbox nor any other column of it contains the token.
      const dump = JSON.stringify(
        (
          await pool.query(
            'SELECT * FROM email_outbox WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows,
      );
      expect(dump).not.toContain(token);
      expect(dump).not.toContain('#token=');
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1 AND token_hash=$2',
            [s.org.id, hashPersonalLinkToken(token)],
          )
        ).rows[0]!.n,
      ).toBe(1);
      expect(await portal.redeem(s.ctx, token)).toMatchObject({
        source: 'mail-link',
      });
      // The nonce alone is no credential.
      expect(await portal.redeem(s.ctx, vars!.accessNonce!)).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('keeps step-up code digits out of the outbox and stores only a keyed hash', async () => {
    const { s, pool, portal, outbox } = await setup('p-ob-code');
    try {
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const session = (await portal.redeem(
        s.ctx,
        await mailTokenOf(pool, s.org.id),
      ))!;
      expect(await portal.requestStepUp(s.ctx, session.token, 'de')).toBe(true);
      const [vars] = await outbox('driver-portal-stepup');
      expect(Object.keys(vars!).sort()).toEqual([
        'accessNonce',
        'eventName',
        'recipientName',
      ]);
      const code = await stepUpCodeOf(pool, s.org.id);
      expect(code).toMatch(/^\d{6}$/);
      const { rows } = await pool.query(
        'SELECT code_hash FROM participant_step_up_code WHERE organization_id=$1',
        [s.org.id],
      );
      // Six digits behind a plain sha256 could be read back from a dump.
      expect(rows[0]!.code_hash).not.toBe(hashPersonalLinkToken(code));
      expect(await portal.confirmStepUp(s.ctx, session.token, code)).toBe(true);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('without the server key no credential is minted and no code is mailed', async () => {
    const { s, pool, portal } = await setup('p-ob-nokey');
    try {
      configureParticipantAccessKey(undefined);
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows[0]!.n,
      ).toBe(0);
    } finally {
      useTestParticipantAccessKey();
      await s.cleanup();
      await pool.end();
    }
  });
});
