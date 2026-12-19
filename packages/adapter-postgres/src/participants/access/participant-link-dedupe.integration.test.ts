import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { queueEntryNotification } from '../notifications/participant-notification-mail.js';
import {
  mailTokenOf,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();

const setup = async (label: string) => {
  const { db, pool } = await createDatabase(url!);
  const s = await seedPaths(db, pool, label);
  const entryId = await s.addEntry('ok-1');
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
  const tokens = async () =>
    Number(
      (
        await pool.query(
          'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1',
          [s.org.id],
        )
      ).rows[0]!.n,
    );
  const mails = async (templateKey: string) =>
    Number(
      (
        await pool.query(
          'SELECT count(*)::int AS n FROM email_outbox WHERE organization_id=$1 AND template_key=$2',
          [s.org.id, templateKey],
        )
      ).rows[0]!.n,
    );
  return { db, pool, s, entryId, portal, tokens, mails };
};

/** Review P2-1/P2-2 (PR #306): the one-minute dedupe only guards the request side and ignores revoked links. */
describe.skipIf(!url)('personal link dedupe (#291)', () => {
  it('serializes concurrent requests and resends without invalidating earlier links', async () => {
    const { pool, s, portal, tokens, mails } = await setup('p-dd-race');
    try {
      await portal.request(s.ctx, s.slug, 'nobody@example.test', 'de');
      expect(await tokens()).toBe(0);
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const original = await mailTokenOf(pool, s.org.id);
      await pool.query(
        "UPDATE participant_mail_token SET created_at=now()-interval '2 minutes' WHERE organization_id=$1",
        [s.org.id],
      );
      // Request and one-click resend share the same group budget, including
      // callers on separate connections (a per-process mutex is insufficient).
      await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          i % 2
            ? portal.request(s.ctx, s.slug, 'erika@example.test', 'de')
            : portal.resendLink(s.ctx, original, 'de'),
        ),
      );
      expect(await tokens()).toBe(2);
      expect(await mails('driver-portal-link')).toBe(2);
      const newest = await mailTokenOf(pool, s.org.id);
      expect(newest).not.toBe(original);
      expect(await portal.redeem(s.ctx, original)).toMatchObject({
        source: 'mail-link',
      });
      expect(await portal.redeem(s.ctx, newest)).toMatchObject({
        source: 'mail-link',
      });
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      expect(await mails('driver-portal-link')).toBe(2);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('two participant mails within a minute each get their own link', async () => {
    const { db, pool, s, entryId, tokens } = await setup('p-dd-notify');
    try {
      await db.transaction(async (tx) => {
        for (const key of ['doc-1', 'doc-2'])
          await queueEntryNotification(tx, s.org.id, entryId, {
            templateKey: 'document-rejected',
            idempotencyKey: key,
            reason: 'unreadable',
          });
      });
      expect(await tokens()).toBe(2);
      const nonces = (
        await pool.query(
          "SELECT variables->>'accessNonce' AS nonce FROM email_outbox WHERE organization_id=$1 AND template_key='document-rejected'",
          [s.org.id],
        )
      ).rows.map((row) => row.nonce as string);
      expect(nonces).toHaveLength(2);
      expect(new Set(nonces).size).toBe(2);
      for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('a request within a minute after a notification mail still dedupes, but a revoked link never blocks a new one', async () => {
    const { db, pool, s, entryId, portal, tokens, mails } =
      await setup('p-dd-revoked');
    try {
      await db.transaction(async (tx) => {
        await queueEntryNotification(tx, s.org.id, entryId, {
          templateKey: 'document-rejected',
          idempotencyKey: 'doc-1',
          reason: 'unreadable',
        });
      });
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      expect(await mails('driver-portal-link')).toBe(0);
      expect(await tokens()).toBe(1);
      // Sign out everywhere revokes the mailed link; the next request gets a
      // working one at once instead of a silent "check your inbox".
      const session = (await portal.redeem(
        s.ctx,
        await mailTokenOf(pool, s.org.id, 'document-rejected'),
      ))!;
      expect(await portal.logoutAll(s.ctx, session.token)).toBe(true);
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      expect(await mails('driver-portal-link')).toBe(1);
      const fresh = await portal.redeem(
        s.ctx,
        await mailTokenOf(pool, s.org.id),
      );
      expect(fresh).toMatchObject({ source: 'mail-link' });
      // The same holds for the one-click resend: a live older link names the
      // group, a younger revoked one must not block the fresh mail.
      const [older] = (
        await pool.query(
          'SELECT id FROM participant_mail_token WHERE organization_id=$1 AND revoked_at IS NULL',
          [s.org.id],
        )
      ).rows;
      await pool.query(
        "UPDATE participant_mail_token SET created_at=now()-interval '5 minutes' WHERE id=$1",
        [older.id],
      );
      await pool.query(
        'UPDATE participant_mail_token SET revoked_at=now() WHERE organization_id=$1 AND id<>$2',
        [s.org.id, older.id],
      );
      await portal.resendLink(s.ctx, await mailTokenOf(pool, s.org.id), 'de');
      expect(await mails('driver-portal-link')).toBe(2);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});
