import { describe, expect, it } from 'vitest';
import { organizationId } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './participants/access/driver-portal.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import { deriveParticipantEmailChangeCode } from './participants/access/participant-access-key.js';
import {
  TEST_PARTICIPANT_ACCESS_KEY,
  useTestParticipantAccessKey,
} from './participants/access/participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();
describe.skipIf(!url)('participant email change (#307)', () => {
  const setup = async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'email-change');
    await s.addEntry('ok-1');
    await pool.query(
      "UPDATE registration_group SET contact_email='old@example.test' WHERE id=$1",
      [s.group.id],
    );
    const portal = createDriverPortalRepository(
      db,
      async () => 'https://example.test',
    );
    const session = async (group = s.group.id, fresh = true) => {
      const token = crypto.randomUUID().replaceAll('-', '').padEnd(43, 'a');
      const result = await pool.query(
        `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour',${fresh ? "now()+interval '10 minutes'" : 'null'}) RETURNING id`,
        [s.org.id, s.event.id, group, hashPersonalLinkToken(token)],
      );
      return { token, id: result.rows[0].id as string };
    };
    const secondGroup = async (email: string | null) =>
      (
        await pool.query(
          'INSERT INTO registration_group(organization_id,event_id,person_id,contact_email) VALUES($1,$2,$3,$4) RETURNING id',
          [s.org.id, s.event.id, s.person.id, email],
        )
      ).rows[0].id as string;
    const code = async (recipient = 'new@example.test') => {
      const row = (
        await pool.query(
          "SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-email-change' AND recipient=$2 ORDER BY created_at DESC LIMIT 1",
          [s.org.id, recipient],
        )
      ).rows[0];
      return deriveParticipantEmailChangeCode(
        TEST_PARTICIPANT_ACCESS_KEY,
        row.variables.accessNonce,
      );
    };
    const cleanup = async () => {
      await s.cleanup();
      await pool.end();
    };
    return { s, pool, portal, session, secondGroup, code, cleanup };
  };
  it('requires an existing fresh step-up for both phases', async () => {
    const t = await setup();
    try {
      const a = await t.session(t.s.group.id, false);
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'new@example.test',
          'de',
        ),
      ).toBe('step_up_required');
      await t.pool.query(
        "UPDATE driver_portal_session SET step_up_expires_at=now()+interval '1 minute' WHERE id=$1",
        [a.id],
      );
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'new@example.test',
          'de',
        ),
      ).toBe(true);
      const code = await t.code();
      await t.pool.query(
        "UPDATE driver_portal_session SET step_up_expires_at=now()-interval '1 second' WHERE id=$1",
        [a.id],
      );
      expect(await t.portal.confirmEmailChange(t.s.ctx, a.token, code)).toBe(
        'step_up_required',
      );
      expect(
        (
          await t.pool.query(
            'SELECT contact_email FROM registration_group WHERE id=$1',
            [t.s.group.id],
          )
        ).rows[0].contact_email,
      ).toBe('old@example.test');
    } finally {
      await t.cleanup();
    }
  });
  it('confirms only the new mailbox, updates group only, revokes all credentials and informs the old mailbox', async () => {
    const t = await setup();
    try {
      const a = await t.session();
      const b = await t.session();
      const other = await t.secondGroup('other@example.test');
      const unrelated = await t.session(other);
      for (const table of ['driver_portal_link', 'participant_mail_token'])
        await t.pool.query(
          `INSERT INTO ${table}(organization_id,event_id,registration_group_id,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour')`,
          [t.s.org.id, t.s.event.id, t.s.group.id, crypto.randomUUID()],
        );
      const before = (
        await t.pool.query('SELECT email FROM person WHERE id=$1', [
          t.s.person.id,
        ])
      ).rows[0].email;
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          ' NEW@EXAMPLE.TEST ',
          'en',
        ),
      ).toBe(true);
      const code = await t.code();
      const rows = await t.pool.query(
        'SELECT variables FROM email_outbox WHERE organization_id=$1',
        [t.s.org.id],
      );
      expect(JSON.stringify(rows.rows)).not.toContain(code);
      expect(await t.portal.confirmEmailChange(t.s.ctx, b.token, code)).toBe(
        false,
      );
      expect(await t.portal.confirmEmailChange(t.s.ctx, a.token, code)).toBe(
        true,
      );
      expect(await t.portal.confirmEmailChange(t.s.ctx, a.token, code)).toBe(
        false,
      );
      expect(
        (
          await t.pool.query(
            'SELECT contact_email FROM registration_group WHERE id=$1',
            [t.s.group.id],
          )
        ).rows[0].contact_email,
      ).toBe('new@example.test');
      expect(
        (
          await t.pool.query('SELECT email FROM person WHERE id=$1', [
            t.s.person.id,
          ])
        ).rows[0].email,
      ).toBe(before);
      for (const table of [
        'driver_portal_session',
        'driver_portal_link',
        'participant_mail_token',
      ])
        expect(
          (
            await t.pool.query(
              `SELECT count(*)::int AS n FROM ${table} WHERE registration_group_id=$1 AND revoked_at IS NULL`,
              [t.s.group.id],
            )
          ).rows[0].n,
        ).toBe(0);
      expect(
        (
          await t.pool.query(
            'SELECT revoked_at FROM driver_portal_session WHERE id=$1',
            [unrelated.id],
          )
        ).rows[0].revoked_at,
      ).toBeNull();
      const info = (
        await t.pool.query(
          "SELECT recipient,locale,variables FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-email-changed'",
          [t.s.org.id],
        )
      ).rows[0];
      expect(info).toMatchObject({
        recipient: 'old@example.test',
        locale: 'en',
      });
      expect(JSON.stringify(info.variables)).not.toContain('new@example.test');
    } finally {
      await t.cleanup();
    }
  });

  it('revokes passenger links mailed to the old group address, not the passenger mailbox', async () => {
    const t = await setup();
    try {
      const session = await t.session();
      const links: string[] = [];
      for (const recipient of [
        ' OLD@EXAMPLE.TEST ',
        'passenger@example.test',
      ]) {
        const entry = await t.s.addEntry('ok-1');
        const passenger = (
          await t.pool.query(
            "INSERT INTO entry_passenger(organization_id,event_id,entry_id,first_name,last_name,source,created_by) VALUES($1,$2,$3,'Co','Driver','admin','test') RETURNING id",
            [t.s.org.id, t.s.event.id, entry],
          )
        ).rows[0].id;
        const link = (
          await t.pool.query(
            "INSERT INTO entry_passenger_link(organization_id,event_id,passenger_id,token_hash,expires_at,created_by) VALUES($1,$2,$3,$4,now()+interval '1 hour','test') RETURNING id",
            [
              t.s.org.id,
              t.s.event.id,
              passenger,
              hashPersonalLinkToken(crypto.randomUUID()),
            ],
          )
        ).rows[0].id;
        links.push(link);
        await t.pool.query(
          "INSERT INTO email_outbox(organization_id,event_id,template_key,template_version,locale,recipient,idempotency_key) VALUES($1,$2,'passenger-link',1,'de',$3,$4)",
          [t.s.org.id, t.s.event.id, recipient, 'passenger-link:' + link],
        );
      }
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          session.token,
          'new@example.test',
          'de',
        ),
      ).toBe(true);
      expect(
        await t.portal.confirmEmailChange(
          t.s.ctx,
          session.token,
          await t.code(),
        ),
      ).toBe(true);
      const revoked = async (id: string) =>
        (
          await t.pool.query(
            'SELECT revoked_at FROM entry_passenger_link WHERE id=$1',
            [id],
          )
        ).rows[0].revoked_at;
      expect(await revoked(links[0]!)).not.toBeNull();
      expect(await revoked(links[1]!)).toBeNull();
    } finally {
      await t.cleanup();
    }
  });
  it('checks effective group emails at request and confirmation and serializes competing confirmations', async () => {
    const t = await setup();
    try {
      const a = await t.session();
      const other = await t.secondGroup(null);
      const b = await t.session(other);
      await t.pool.query(
        "UPDATE person SET email='reserved@example.test' WHERE id=$1",
        [t.s.person.id],
      );
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'RESERVED@example.test',
          'de',
        ),
      ).toBe(false);
      // A stale global address is not reserved after that other group has an override.
      await t.pool.query(
        "UPDATE registration_group SET contact_email='other@example.test' WHERE id=$1",
        [other],
      );
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'shared@example.test',
          'de',
        ),
      ).toBe(true);
      const codeA = await t.code('shared@example.test');
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          b.token,
          'shared@example.test',
          'de',
        ),
      ).toBe(true);
      const codeB = await t.code('shared@example.test');
      const results = await Promise.all([
        t.portal.confirmEmailChange(t.s.ctx, a.token, codeA),
        t.portal.confirmEmailChange(t.s.ctx, b.token, codeB),
      ]);
      expect(results.filter((x) => x === true)).toHaveLength(1);
      expect(
        (
          await t.pool.query(
            "SELECT count(*)::int AS n FROM registration_group WHERE event_id=$1 AND contact_email='shared@example.test'",
            [t.s.event.id],
          )
        ).rows[0].n,
      ).toBe(1);
    } finally {
      await t.cleanup();
    }
  });
  it('caps attempts, lifetime and requests per group across sessions', async () => {
    const t = await setup();
    try {
      const a = await t.session();
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'new@example.test',
          'de',
        ),
      ).toBe(true);
      const code = await t.code();
      const wrong = code === '000000' ? '111111' : '000000';
      const guesses = await Promise.all(
        Array.from({ length: 7 }, () =>
          t.portal.confirmEmailChange(t.s.ctx, a.token, wrong),
        ),
      );
      expect(guesses.every((x) => x === false)).toBe(true);
      expect(await t.portal.confirmEmailChange(t.s.ctx, a.token, code)).toBe(
        false,
      );
      expect(
        (
          await t.pool.query(
            'SELECT attempts FROM participant_email_change WHERE registration_group_id=$1',
            [t.s.group.id],
          )
        ).rows[0].attempts,
      ).toBe(5);
      const b = await t.session();
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          b.token,
          'second@example.test',
          'de',
        ),
      ).toBe(true);
      const second = await t.code('second@example.test');
      await t.pool.query(
        "UPDATE participant_email_change SET expires_at=now()-interval '1 second' WHERE registration_group_id=$1",
        [t.s.group.id],
      );
      expect(await t.portal.confirmEmailChange(t.s.ctx, b.token, second)).toBe(
        false,
      );
      const c = await t.session();
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          c.token,
          'third@example.test',
          'de',
        ),
      ).toBe(true);
      // Retention of expired credentials must not refill the hourly mail budget.
      await t.pool.query(
        'DELETE FROM participant_email_change WHERE registration_group_id=$1',
        [t.s.group.id],
      );
      const d = await t.session();
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          d.token,
          'fourth@example.test',
          'de',
        ),
      ).toBe(false);
    } finally {
      await t.cleanup();
    }
  });
  it('rejects expired, revoked, cross-tenant and erasure-only sessions without writes', async () => {
    const t = await setup();
    try {
      const a = await t.session();
      expect(
        await t.portal.requestEmailChange(
          { ...t.s.ctx, organizationId: organizationId(crypto.randomUUID()) },
          a.token,
          'new@example.test',
          'de',
        ),
      ).toBe(false);
      for (const update of [
        "expires_at=now()-interval '1 second'",
        "expires_at=now()+interval '1 hour',revoked_at=now()",
        'revoked_at=null,health_erasure_only=true',
      ]) {
        await t.pool.query(
          `UPDATE driver_portal_session SET ${update} WHERE id=$1`,
          [a.id],
        );
        expect(
          await t.portal.requestEmailChange(
            t.s.ctx,
            a.token,
            'new@example.test',
            'de',
          ),
        ).toBe(false);
      }
      expect(
        (
          await t.pool.query(
            'SELECT count(*)::int AS n FROM participant_email_change WHERE registration_group_id=$1',
            [t.s.group.id],
          )
        ).rows[0].n,
      ).toBe(0);
    } finally {
      await t.cleanup();
    }
  });
  it('does not reserve addresses across events and refuses archived-event requests and confirmations', async () => {
    const t = await setup();
    try {
      const a = await t.session();
      const otherEvent = (
        await t.pool.query(
          'INSERT INTO event(organization_id,slug,name,starts_on,ends_on) SELECT organization_id,$2,name,starts_on,ends_on FROM event WHERE id=$1 RETURNING id',
          [t.s.event.id, crypto.randomUUID()],
        )
      ).rows[0].id;
      await t.pool.query(
        "INSERT INTO registration_group(organization_id,event_id,person_id,contact_email) VALUES($1,$2,$3,'new@example.test')",
        [t.s.org.id, otherEvent, t.s.person.id],
      );
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'new@example.test',
          'de',
        ),
      ).toBe(true);
      const code = await t.code();
      await t.pool.query("UPDATE event SET status='archived' WHERE id=$1", [
        t.s.event.id,
      ]);
      expect(
        await t.portal.requestEmailChange(
          t.s.ctx,
          a.token,
          'another@example.test',
          'de',
        ),
      ).toBe(false);
      expect(await t.portal.confirmEmailChange(t.s.ctx, a.token, code)).toBe(
        false,
      );
    } finally {
      const client = await t.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "select set_config('app.event_maintenance','on',true)",
        );
        await client.query("UPDATE event SET status='open' WHERE id=$1", [
          t.s.event.id,
        ]);
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      await t.cleanup();
    }
  });
});
