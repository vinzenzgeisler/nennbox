import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createDatabase,
  migrate,
  organizations,
  events,
  createLegalTextRepository,
} from './index.js';
import { adminContext } from './participants/memory/participant-memory-context.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('legal provider activation', () => {
  it('discloses only effective club/event payments and the tenant-bound ticket mailbox', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    try {
      const [a, b] = await db
        .insert(organizations)
        .values(
          ['a', 'b'].map((label) => ({
            slug: 'legal-providers-' + label + crypto.randomUUID(),
            name: 'Club ' + label,
            timezone: 'UTC',
            locale: 'de',
            registrationFormConfig: { payments: { onlineEnabled: false } },
          })),
        )
        .returning();
      const [event] = await db
        .insert(events)
        .values({
          organizationId: a!.id,
          slug: 'race',
          name: 'Race',
          startsOn: '2030-01-01',
          endsOn: '2030-01-02',
          registrationFormConfig: { payments: { onlineEnabled: true } },
        })
        .returning();
      const runtime = {
        stripeEnabled: true,
        imapHost: 'imap.club.test',
        imapMailbox: 'Replies',
        imapOrganizationId: a!.id,
      };
      const repo = createLegalTextRepository(db, runtime);
      const privacy = async (id: string, eventId?: string) =>
        (await repo.list(adminContext(id), eventId))!.documents.find(
          (d) => d.kind === 'privacy',
        )!.suggestedText;
      expect(await privacy(a!.id)).not.toContain('Stripe');
      expect(await privacy(a!.id)).toContain('imap.club.test');
      expect(await privacy(b!.id)).not.toContain('imap.club.test');
      expect(await privacy(a!.id, event!.id)).toContain('Stripe');
      await db
        .update(organizations)
        .set({ registrationFormConfig: { payments: { onlineEnabled: true } } })
        .where(eq(organizations.id, a!.id));
      await db
        .update(events)
        .set({ registrationFormConfig: { payments: { onlineEnabled: false } } })
        .where(eq(events.id, event!.id));
      expect(await privacy(a!.id)).toContain('Stripe');
      expect(await privacy(a!.id, event!.id)).not.toContain('Stripe');
      const unavailable = createLegalTextRepository(db, {
        ...runtime,
        stripeEnabled: false,
        imapOrganizationId: b!.id,
      });
      const text = (await unavailable.list(
        adminContext(a!.id),
      ))!.documents.find((d) => d.kind === 'privacy')!.suggestedText;
      expect(text).not.toContain('Stripe');
      expect(text).not.toContain('imap.club.test');
      const unbound = createLegalTextRepository(db, {
        imapHost: 'imap.unbound.test',
      });
      expect(
        JSON.stringify(await unbound.list(adminContext(a!.id))),
      ).not.toContain('imap.unbound.test');
    } finally {
      await pool.end();
    }
  });
});
