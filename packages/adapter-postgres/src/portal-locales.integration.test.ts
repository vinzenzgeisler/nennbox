import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { deriveParticipantEmailChangeCode } from './participant-access-key.js';
import {
  mailTokenOf,
  stepUpCodeOf,
  TEST_PARTICIPANT_ACCESS_KEY,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();
const setup = async () => {
  const { db, pool } = await createDatabase(url!);
  const s = await seedPaths(db, pool, 'portal-locales-109h');
  await s.addEntry('ok-1');
  const email = 'portal-109h-' + crypto.randomUUID() + '@example.test';
  await pool.query(
    'UPDATE registration_group SET contact_email=$2 WHERE id=$1',
    [s.group.id, email],
  );
  await pool.query(
    "UPDATE entry SET verification_status='verified' WHERE registration_group_id=$1",
    [s.group.id],
  );
  const portal = createDriverPortalRepository(
    db,
    async () => 'https://portal-109h.example.test',
  );
  const outbox = async (template: string) =>
    (
      await pool.query(
        'SELECT locale,recipient,variables FROM email_outbox WHERE organization_id=$1 AND template_key=$2 ORDER BY created_at DESC,id DESC',
        [s.org.id, template],
      )
    ).rows;
  return {
    s,
    pool,
    portal,
    email,
    outbox,
    cleanup: async () => {
      await s.cleanup();
      await pool.end();
    },
  };
};

describe.skipIf(!url)('portal participant locale persistence', () => {
  it.each(['de', 'en', 'cs', 'pl'] as const)(
    'retains %s through link, resend, step-up and both address-change mails',
    async (locale) => {
      const t = await setup();
      try {
        await t.pool.query(
          'UPDATE registration_group SET language=$2 WHERE id=$1',
          [t.s.group.id, locale],
        );
        await t.portal.request(t.s.ctx, t.s.slug, t.email, locale);
        expect((await t.outbox('driver-portal-link'))[0]).toMatchObject({
          locale,
          recipient: t.email,
        });
        const token = await mailTokenOf(t.pool, t.s.org.id);
        const session = (await t.portal.redeem(t.s.ctx, token))!;
        expect(session).not.toBeNull();
        await t.pool.query(
          "UPDATE participant_mail_token SET created_at=now()-interval '2 minutes' WHERE organization_id=$1",
          [t.s.org.id],
        );
        expect(
          await t.portal.resendLink(t.s.ctx, token, locale),
        ).not.toBeNull();
        const links = await t.outbox('driver-portal-link');
        expect(links).toHaveLength(2);
        expect(links.every((row) => row.locale === locale)).toBe(true);
        expect(
          await t.portal.requestStepUp(t.s.ctx, session.token, locale),
        ).toBe(true);
        expect((await t.outbox('driver-portal-stepup'))[0].locale).toBe(locale);
        expect(
          await t.portal.confirmStepUp(
            t.s.ctx,
            session.token,
            await stepUpCodeOf(t.pool, t.s.org.id),
          ),
        ).toBe(true);
        const next = 'portal-new-109h-' + crypto.randomUUID() + '@example.test';
        expect(
          await t.portal.requestEmailChange(
            t.s.ctx,
            session.token,
            next,
            locale,
          ),
        ).toBe(true);
        const [mail] = await t.outbox('driver-portal-email-change');
        expect(mail).toMatchObject({ locale, recipient: next });
        expect(
          (
            await t.pool.query(
              'SELECT locale FROM participant_email_change WHERE organization_id=$1',
              [t.s.org.id],
            )
          ).rows[0].locale,
        ).toBe(locale);
        const code = deriveParticipantEmailChangeCode(
          TEST_PARTICIPANT_ACCESS_KEY,
          mail.variables.accessNonce,
        );
        expect(
          await t.portal.confirmEmailChange(t.s.ctx, session.token, code),
        ).toBe(true);
        expect(
          (await t.outbox('driver-portal-email-changed'))[0],
        ).toMatchObject({ locale, recipient: t.email });
        expect(
          (
            await t.pool.query(
              'SELECT language,contact_email FROM registration_group WHERE id=$1',
              [t.s.group.id],
            )
          ).rows[0],
        ).toEqual({ language: locale, contact_email: next });
      } finally {
        await t.cleanup();
      }
    },
  );
  it('rejects unknown stored locales instead of relabeling the confirmation German', async () => {
    const t = await setup();
    try {
      await t.portal.request(t.s.ctx, t.s.slug, t.email, 'en');
      const session = (await t.portal.redeem(
        t.s.ctx,
        await mailTokenOf(t.pool, t.s.org.id),
      ))!;
      expect(await t.portal.requestStepUp(t.s.ctx, session.token, 'en')).toBe(
        true,
      );
      expect(
        await t.portal.confirmStepUp(
          t.s.ctx,
          session.token,
          await stepUpCodeOf(t.pool, t.s.org.id),
        ),
      ).toBe(true);
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          session.token,
          'portal-invalid-109h-' + crypto.randomUUID() + '@example.test',
          'en',
        ),
      ).toBe(true);
      const [mail] = await t.outbox('driver-portal-email-change');
      await t.pool.query(
        "UPDATE participant_email_change SET locale='fr' WHERE organization_id=$1",
        [t.s.org.id],
      );
      const code = deriveParticipantEmailChangeCode(
        TEST_PARTICIPANT_ACCESS_KEY,
        mail.variables.accessNonce,
      );
      await expect(
        t.portal.confirmEmailChange(t.s.ctx, session.token, code),
      ).rejects.toThrow();
      expect(await t.outbox('driver-portal-email-changed')).toEqual([]);
      expect(
        (
          await t.pool.query(
            'SELECT contact_email FROM registration_group WHERE id=$1',
            [t.s.group.id],
          )
        ).rows[0].contact_email,
      ).toBe(t.email);
    } finally {
      await t.cleanup();
    }
  });
});
