import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createEntryTransitionMethod } from '../../entry-transition-method.js';
import { loadOutboxMailTemplate } from '../../mail-templates.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'participant notifications: exactly one mail per event',
  () => {
    it('sends one mail per entry for a double click, a retry and a bulk action, and none across tenants', async () => {
      const { db, pool } = await createDatabase(url!);
      const a = await seedPaths(db, pool, 'once-a', { max: null });
      const b = await seedPaths(db, pool, 'once-b', { max: null });
      try {
        await pool.query(
          "UPDATE person SET email='a@example.test' WHERE id=$1",
          [a.person.id],
        );
        await pool.query(
          "UPDATE person SET email='b@example.test' WHERE id=$1",
          [b.person.id],
        );
        const transition = createEntryTransitionMethod(db).transition;
        const single = await a.addEntry('pending');
        // Double click: two simultaneous requests for the same transition.
        const results = await Promise.all([
          transition(
            a.ctx,
            single,
            'acceptance',
            'pending',
            'ok-1',
            'office',
            'x',
          ),
          transition(
            a.ctx,
            single,
            'acceptance',
            'pending',
            'ok-1',
            'office',
            'x',
          ),
        ]);
        expect(results.filter(Boolean)).toHaveLength(1);
        // Retry afterwards.
        expect(
          await transition(
            a.ctx,
            single,
            'acceptance',
            'pending',
            'ok-1',
            'office',
            'x',
          ),
        ).toBeNull();
        // Bulk action, executed twice at once (a second click on "Alle zulassen").
        const bulk = await Promise.all(
          Array.from({ length: 3 }, () => a.addEntry('pending')),
        );
        await Promise.all(
          [...bulk, ...bulk].map((id) =>
            transition(
              a.ctx,
              id,
              'acceptance',
              'pending',
              'ok-1',
              'office',
              'bulk',
            ),
          ),
        );
        // The other tenant cannot trigger or receive anything for these entries.
        expect(
          await transition(
            b.ctx,
            bulk[0]!,
            'acceptance',
            'ok-1',
            'gone-r',
            'office',
            'x',
          ),
        ).toBeNull();
        const mails = (
          await pool.query(
            "SELECT registration_group_id, template_key, recipient, idempotency_key FROM email_outbox WHERE organization_id=$1 AND template_key='accepted'",
            [a.org.id],
          )
        ).rows;
        // All entries share one registration group; every accepted entry owes exactly one mail.
        expect(mails).toHaveLength(4);
        expect(new Set(mails.map((m) => m.idempotency_key)).size).toBe(4);
        expect(mails.every((m) => m.recipient === 'a@example.test')).toBe(true);
        expect(
          (
            await pool.query(
              'SELECT id FROM email_outbox WHERE organization_id=$1',
              [b.org.id],
            )
          ).rows,
        ).toHaveLength(0);
      } finally {
        await a.cleanup();
        await b.cleanup();
        await pool.end();
      }
    });

    it('reads the template of the own organization only and renders a link button without leaking markup', async () => {
      const { db, pool } = await createDatabase(url!);
      const a = await seedPaths(db, pool, 'tpl-a');
      const b = await seedPaths(db, pool, 'tpl-b');
      try {
        const custom = {
          enabled: true,
          subject: 'Eigen: {{eventName}}',
          text: 'Hallo {{recipientName}} <b>fett</b>',
        };
        const { defaultParticipantNotificationSettings } =
          await import('@nennbox/core');
        const full = defaultParticipantNotificationSettings();
        Object.assign(full.accepted.de, custom);
        await pool.query(
          'UPDATE organization SET participant_notification_settings=$2 WHERE id=$1',
          [a.org.id, JSON.stringify(full)],
        );
        const own = await loadOutboxMailTemplate(
          db,
          a.org.id,
          'accepted',
          1,
          'de',
        );
        expect(own!.subject).toBe('Eigen: {{eventName}}');
        // A custom text without a link still ends with the entry button.
        expect(own!.text).toContain('Zu deiner Nennung: {{portalUrl}}');
        expect(own!.html).toContain('&lt;b&gt;fett&lt;/b&gt;');
        expect(own!.html).toMatch(
          /<a href="\{\{portalUrl\}\}"[^>]*>Zu deiner Nennung<\/a>/,
        );
        const foreign = await loadOutboxMailTemplate(
          db,
          b.org.id,
          'accepted',
          1,
          'de',
        );
        expect(foreign!.subject).toBe(
          'Deine Nennung ist zugelassen: {{eventName}}',
        );
      } finally {
        await a.cleanup();
        await b.cleanup();
        await pool.end();
      }
    });
  },
);
