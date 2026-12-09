import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { createEntryDetailRepository } from './entry-detail.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import type { EntryDriverPatch } from '@nennbox/core';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

const mailTokenOf = async (pool: import('pg').Pool, org: string) => {
  const {
    rows: [row],
  } = await pool.query(
    "SELECT variables->>'linkUrl' AS link FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-link' ORDER BY created_at DESC LIMIT 1",
    [org],
  );
  const fragment = new URL(row!.link as string).hash;
  return new URLSearchParams(fragment.slice(1)).get('token')!;
};

const outboxCount = async (pool: import('pg').Pool, org: string, key: string) =>
  Number(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM email_outbox WHERE organization_id=$1 AND template_key=$2',
        [org, key],
      )
    ).rows[0]!.n,
  );

describe.skipIf(!url)('personal participant mail links (#291)', () => {
  it('mints a link per request mail, redeems it multi-use into a sliding session and audits every redeem', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'p-access');
    try {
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
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      expect(await outboxCount(pool, s.org.id, 'driver-portal-link')).toBe(1);
      const mailToken = await mailTokenOf(pool, s.org.id);
      // Unknown and malformed tokens answer exactly like revoked ones.
      expect(await portal.redeem(s.ctx, 'z'.repeat(43))).toBeNull();
      expect(await portal.redeem(s.ctx, 'short')).toBeNull();
      // Mail links are multi-use while they live: every redeem of the same
      // mailed link opens its own device session.
      const first = await portal.redeem(s.ctx, mailToken);
      const second = await portal.redeem(s.ctx, mailToken);
      expect(first).toMatchObject({
        source: 'mail-link',
        maxAgeSeconds: 30 * 24 * 60 * 60,
      });
      expect(second).toMatchObject({ source: 'mail-link' });
      expect(first!.token).not.toBe(second!.token);
      expect(await portal.session(s.ctx, first!.token)).not.toBeNull();
      expect(await portal.view(s.ctx, first!.token)).not.toBeNull();
      const audits = (
        await pool.query(
          "SELECT count(*)::int AS n FROM driver_portal_audit_event WHERE organization_id=$1 AND action='redeem'",
          [s.org.id],
        )
      ).rows[0]!.n;
      expect(audits).toBe(2);
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('"überall abmelden" and the office revocation kill every credential of the group; the resend only ever mails the current address', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'p-revoke');
    try {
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
      const details = createEntryDetailRepository(db);
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const mailToken = await mailTokenOf(pool, s.org.id);
      const session = (await portal.redeem(s.ctx, mailToken))!;
      // Participant-side "überall abmelden".
      expect(await portal.logoutAll(s.ctx, session.token)).toBe(true);
      expect(await portal.session(s.ctx, session.token)).toBeNull();
      expect(await portal.redeem(s.ctx, mailToken)).toBeNull();
      expect(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM driver_portal_audit_event WHERE organization_id=$1 AND action='logout-all'",
            [s.org.id],
          )
        ).rows[0]!.n,
      ).toBe(1);
      // Office revocation through the admin repository. Age the minted token
      // first: #291 dedupes re-requests within a minute per group.
      await pool.query(
        "UPDATE participant_mail_token SET created_at=now()-interval '2 minutes' WHERE organization_id=$1",
        [s.org.id],
      );
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const mailToken2 = await mailTokenOf(pool, s.org.id);
      expect(await details.revokePortalAccess(s.ctx, entryId)).toBe(true);
      expect(await portal.redeem(s.ctx, mailToken2)).toBeNull();
      expect(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM driver_portal_audit_event WHERE organization_id=$1 AND action='revoke'",
            [s.org.id],
          )
        ).rows[0]!.n,
      ).toBe(1);
      // Expired link: resend target is masked, one click mails a fresh link
      // to the CURRENT address; a flooded resend sends nothing more. Age the
      // tokens again: #291 dedupes re-requests within a minute per group.
      await pool.query(
        "UPDATE participant_mail_token SET created_at=now()-interval '2 minutes' WHERE organization_id=$1",
        [s.org.id],
      );
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const dead = await mailTokenOf(pool, s.org.id);
      // Age the token too: the one-click resend dedupes within a minute.
      await pool.query(
        "UPDATE participant_mail_token SET expires_at=now()-interval '1 second', created_at=now()-interval '2 minutes' WHERE token_hash=$1",
        [hashPersonalLinkToken(dead)],
      );
      expect(await portal.mailLinkResendInfo(s.ctx, dead)).toEqual({
        maskedEmail: 'e***@example.test',
      });
      const mailsBefore = await outboxCount(
        pool,
        s.org.id,
        'driver-portal-link',
      );
      expect(await portal.resendLink(s.ctx, dead, 'de')).toEqual({
        maskedEmail: 'e***@example.test',
      });
      expect(await outboxCount(pool, s.org.id, 'driver-portal-link')).toBe(
        mailsBefore + 1,
      );
      expect(await portal.resendLink(s.ctx, dead, 'de')).toEqual({
        maskedEmail: 'e***@example.test',
      });
      expect(await outboxCount(pool, s.org.id, 'driver-portal-link')).toBe(
        mailsBefore + 1,
      );
      // A revoked token names no resend target.
      await details.revokePortalAccess(s.ctx, entryId);
      expect(await portal.mailLinkResendInfo(s.ctx, dead)).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('step-up unlocks sensitive actions with a single-use code and never blocks health-data erasure after withdrawal', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'p-stepup');
    try {
      const entryId = await s.addEntry('ok-1');
      await pool.query(
        "UPDATE registration_group SET contact_email='erika@example.test', blood_group='A+' WHERE id=$1",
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
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const mailToken = await mailTokenOf(pool, s.org.id);
      const session = (await portal.redeem(s.ctx, mailToken))!;
      // A fresh link (younger than 15 minutes) already counts as step-up.
      expect(
        (
          await pool.query(
            'SELECT step_up_expires_at IS NOT NULL AS up FROM driver_portal_session WHERE token_hash=$1',
            [hashPersonalLinkToken(session.token)],
          )
        ).rows[0]!.up,
      ).toBe(true);
      // Wrong code burns one attempt, the mailed code opens the window once.
      const stepUpMails = await outboxCount(
        pool,
        s.org.id,
        'driver-portal-stepup',
      );
      expect(await portal.requestStepUp(s.ctx, session.token, 'de')).toBe(true);
      expect(await outboxCount(pool, s.org.id, 'driver-portal-stepup')).toBe(
        stepUpMails + 1,
      );
      const code = (
        await pool.query(
          "SELECT variables->>'code' AS code FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-stepup' ORDER BY created_at DESC LIMIT 1",
          [s.org.id],
        )
      ).rows[0]!.code as string;
      expect(code).toMatch(/^\d{6}$/);
      expect(await portal.confirmStepUp(s.ctx, session.token, '000000')).toBe(
        false,
      );
      expect(await portal.confirmStepUp(s.ctx, session.token, code)).toBe(true);
      expect(await portal.confirmStepUp(s.ctx, session.token, code)).toBe(
        false,
      );
      // Full withdrawal: mail links die, the session narrows to erasure-only.
      // The remaining erasure right must NOT require a step-up (#291).
      expect(await portal.withdraw(s.ctx, session.token, entryId)).toBe(true);
      expect(await portal.redeem(s.ctx, mailToken)).toBeNull();
      expect(await portal.requestStepUp(s.ctx, session.token, 'de')).toBe(
        false,
      );
      expect(await portal.session(s.ctx, session.token)).toBeNull();
      expect(await portal.deleteHealthData(s.ctx, session.token, entryId)).toBe(
        true,
      );
      expect(
        (
          await pool.query(
            'SELECT blood_group FROM registration_group WHERE id=$1',
            [s.group.id],
          )
        ).rows[0]!.blood_group,
      ).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('a contact-address change revokes every credential of the registration', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'p-address');
    try {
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
      const details = createEntryDetailRepository(db);
      await portal.request(s.ctx, s.slug, 'erika@example.test', 'de');
      const mailToken = await mailTokenOf(pool, s.org.id);
      const session = (await portal.redeem(s.ctx, mailToken))!;
      // The office writes a new contact address for the group (patch cast:
      // the public contract does not expose contactEmail yet, the hook must
      // fire on the write itself).
      await details.updateDriver(
        s.ctx,
        entryId,
        { contactEmail: 'neu@example.test' } as EntryDriverPatch,
        'tester',
      );
      expect(await portal.session(s.ctx, session.token)).toBeNull();
      expect(await portal.redeem(s.ctx, mailToken)).toBeNull();
      expect(await portal.mailLinkResendInfo(s.ctx, mailToken)).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});
