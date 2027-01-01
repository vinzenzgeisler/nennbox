import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  createRequestContext,
  organizationId,
  staticCanonicalOrigin,
} from '@nennbox/core';
import {
  createDatabase,
  createPublicRegistrationService,
  events,
  organizations,
} from './index.js';
import { registrationFormDrafts } from './schema/forms.js';
import { emailOutbox } from './mail-schema.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('offered draft languages', () => {
  it('rejects disallowed writes/resumes without consuming tokens or enqueueing mail', async () => {
    const { db, pool } = await createDatabase(url!);
    try {
      const [org] = await db
        .insert(organizations)
        .values({
          slug: 'language-drafts-' + crypto.randomUUID(),
          name: 'Language drafts',
          timezone: 'UTC',
          locale: 'de',
        })
        .returning();
      const ctx = createRequestContext({
        deploymentMode: 'community',
        organizationId: organizationId(org!.id),
        permissions: new Set(),
        capabilities: new Set(),
        correlationId: crypto.randomUUID(),
      });
      const [event] = await db
        .insert(events)
        .values({
          organizationId: org!.id,
          slug: 'languages',
          name: 'Languages',
          startsOn: '2030-06-01',
          endsOn: '2030-06-02',
          status: 'open',
          languages: ['de'],
        })
        .returning();
      const service = createPublicRegistrationService(db, {
        canonicalOrigin: staticCanonicalOrigin(
          'https://languages.example.test',
        ),
      });
      const email =
        'language-draft-db-' + crypto.randomUUID() + '@example.test';
      const draft = { firstName: 'Language', lastName: 'Draft' };
      const drafts = () =>
        db
          .select()
          .from(registrationFormDrafts)
          .where(eq(registrationFormDrafts.eventId, event!.id));
      const mails = () =>
        db
          .select()
          .from(emailOutbox)
          .where(eq(emailOutbox.organizationId, org!.id));
      await expect(
        service.saveDraft(ctx, event!.slug, email, 'en', draft),
      ).rejects.toMatchObject({ reason: 'language-not-offered' });
      expect(await drafts()).toHaveLength(0);
      expect(await mails()).toHaveLength(0);
      await service.saveDraft(ctx, event!.slug, email, 'de', draft);
      const [saved] = await drafts();
      const [mail] = await mails();
      expect(saved!.language).toBe('de');
      expect(mail!.locale).toBe('de');
      const token = new URL(mail!.variables.resumeUrl!).hash.slice(
        '#token='.length,
      );
      expect(saved!.resumeTokenHash).toBe(
        createHash('sha256').update(token).digest('hex'),
      );
      // A language removed after saving must not silently relabel a draft.
      await db
        .update(events)
        .set({ languages: ['en'] })
        .where(eq(events.id, event!.id));
      await expect(service.resumeDraft(ctx, token)).rejects.toMatchObject({
        reason: 'language-not-offered',
      });
      expect((await drafts())[0]!.consumedAt).toBeNull();
      expect((await drafts())[0]!.draftData).toEqual(draft);
      expect(await mails()).toHaveLength(1);
      await expect(
        service.saveDraft(ctx, event!.slug, email, 'de', draft),
      ).rejects.toMatchObject({ reason: 'language-not-offered' });
      // Restore the offered language: the same token is still usable exactly once.
      await db
        .update(events)
        .set({ languages: ['de', 'en'] })
        .where(eq(events.id, event!.id));
      expect(await service.resumeDraft(ctx, token)).toMatchObject({
        eventSlug: 'languages',
        language: 'de',
        draft,
      });
      expect(await service.resumeDraft(ctx, token)).toBeNull();
      // Existing default DE/EN events still accept and resume English drafts.
      await service.saveDraft(ctx, event!.slug, email, 'en', draft);
      const english = (await mails()).find((item) => item.locale === 'en')!;
      const englishToken = new URL(english.variables.resumeUrl!).hash.slice(
        '#token='.length,
      );
      expect(await service.resumeDraft(ctx, englishToken)).toMatchObject({
        language: 'en',
        draft,
      });
    } finally {
      await pool.end();
    }
  });
});
