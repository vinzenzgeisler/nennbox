import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createPostgresTicketRepository } from '../../tickets.js';
import { mintParticipantMailLink } from './participant-access-token.js';
import { useTestParticipantAccessKey } from './participant-access-fixture.js';
import type { RequestContext } from '@nennbox/core';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();

/** Review finding P0-2 (PR #306): a personal link only ever goes to the group's current contact address. */
describe.skipIf(!url)(
  'personal links bind to the contact address (#291)',
  () => {
    const setup = async (label: string) => {
      const { db, pool } = await createDatabase(url!);
      const s = await seedPaths(db, pool, label);
      const entryId = await s.addEntry('ok-1');
      await pool.query(
        "UPDATE registration_group SET contact_email=' Erika@Example.test ' WHERE id=$1",
        [s.group.id],
      );
      const office: RequestContext = {
        ...s.ctx,
        permissions: new Set([
          'entry:read',
          'entry:write',
          'ticket:read',
          'ticket:write',
        ]),
      };
      const tokens = async () =>
        Number(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1',
              [s.org.id],
            )
          ).rows[0]!.n,
        );
      const lastTicketMail = async () =>
        (
          await pool.query(
            "SELECT variables::text AS vars FROM email_outbox WHERE organization_id=$1 AND template_key='ticket-message' ORDER BY created_at DESC LIMIT 1",
            [s.org.id],
          )
        ).rows[0]!.vars as string;
      const reply = (participantEmail: string) =>
        createPostgresTicketRepository(db).create(office, {
          eventId: s.event.id,
          entryId,
          subject: 'Frage',
          body: 'Antwort des Nennbüros',
          participantEmail,
          author: 'office',
        });
      return { s, pool, db, tokens, lastTicketMail, reply };
    };

    it('a ticket reply to a foreign address carries only the portal path and mints no credential', async () => {
      const { s, pool, tokens, lastTicketMail, reply } =
        await setup('p-tk-foreign');
      try {
        await reply('beifahrer@example.test');
        expect(await tokens()).toBe(0);
        const vars = await lastTicketMail();
        expect(vars).not.toContain('token=');
        expect(vars).not.toContain('accessNonce');
        expect(vars).toContain(`/events/${s.slug}/my-entry`);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('a ticket reply to the current contact address (case and spaces ignored) gets a personal link', async () => {
      const { s, pool, tokens, reply } = await setup('p-tk-own');
      try {
        await reply('erika@EXAMPLE.test');
        expect(await tokens()).toBe(1);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('after an address change an old ticket address gets no new credential', async () => {
      const { s, pool, tokens, lastTicketMail, reply } =
        await setup('p-tk-stale');
      try {
        await pool.query(
          "UPDATE registration_group SET contact_email='neu@example.test' WHERE id=$1",
          [s.group.id],
        );
        await reply('erika@example.test');
        expect(await tokens()).toBe(0);
        expect(await lastTicketMail()).not.toContain('token=');
        await reply('neu@example.test');
        expect(await tokens()).toBe(1);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });

    it('mintParticipantMailLink itself refuses a missing or foreign recipient for every caller', async () => {
      const { s, pool, db, tokens } = await setup('p-tk-mint');
      try {
        const args = {
          organizationId: s.org.id,
          eventId: s.event.id,
          registrationGroupId: s.group.id,
        };
        for (const recipient of [null, undefined, '', 'fremd@example.test']) {
          const minted = await mintParticipantMailLink(db, {
            ...args,
            recipient,
          });
          expect(minted?.tokenId).toBeNull();
          expect(minted?.path).not.toContain('token=');
        }
        expect(await tokens()).toBe(0);
        const own = await mintParticipantMailLink(db, {
          ...args,
          recipient: 'ERIKA@example.test ',
        });
        expect(own?.tokenId).toBeTruthy();
        expect(await tokens()).toBe(1);
      } finally {
        await s.cleanup();
        await pool.end();
      }
    });
  },
);
