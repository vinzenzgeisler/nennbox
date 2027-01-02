import { staticCanonicalOrigin } from '@nennbox/core';
import { createRegistrationFormMethods } from './registration-form.js';
import { labelMigrationFixture } from './workflow-label-migration-fixture.js';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import {
  createEventClassRepository,
  createEventRepository,
  createEventSetupRepository,
} from './events.js';
import { eventClasses, events, organizations } from './schema/organization.js';
import { eventClassPricingRules } from './schema/billing.js';
import { eventConsentTermsAudit } from './schema/forms.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const input = {
  slug: 'event-languages',
  name: 'Original name',
  startsOn: '2030-06-01',
  endsOn: '2030-06-02',
};

describe.skipIf(!url)('event language persistence', () => {
  it('backfills existing DE/EN event data without changing authored text or consent', async () => {
    const { pool } = await createDatabase(url!);
    const client = await pool.connect();
    try {
      await client.query(
        'CREATE TEMP TABLE event_language_migration_legacy (name text NOT NULL, consent_terms jsonb NOT NULL)',
      );
      await client.query(
        'CREATE TEMP TABLE class_language_migration_legacy (name text NOT NULL)',
      );
      const consent = [
        {
          key: 'participation',
          language: 'en',
          text: 'Exact English consent',
          hash: 'unchanged',
        },
      ];
      await client.query(
        'INSERT INTO event_language_migration_legacy VALUES ($1, $2)',
        ['Legacy name', JSON.stringify(consent)],
      );
      await client.query(
        "INSERT INTO class_language_migration_legacy VALUES ('Legacy class')",
      );
      const migration = await readFile(
        new URL('../migrations/0097_event_languages.sql', import.meta.url),
        'utf8',
      );
      await client.query(
        migration
          .replaceAll('"event_class"', '"class_language_migration_legacy"')
          .replaceAll('"event"', '"event_language_migration_legacy"'),
      );
      expect(
        (await client.query('SELECT * FROM event_language_migration_legacy'))
          .rows,
      ).toEqual([
        {
          name: 'Legacy name',
          consent_terms: consent,
          languages: ['de', 'en'],
          translations: {},
        },
      ]);
      expect(
        (await client.query('SELECT * FROM class_language_migration_legacy'))
          .rows,
      ).toEqual([{ name: 'Legacy class', translations: {} }]);
    } finally {
      client.release();
      await pool.end();
    }
  });
  it('seeds the historical class schema before upgrading to language columns', async () => {
    const fixture = await labelMigrationFixture(url!);
    try {
      const seed = await fixture.seed('language-historical');
      expect(seed.klass).toMatchObject({
        name: 'Open',
        maxParticipants: 2,
        maxDisplacementCc: 2000,
      });
      await fixture.upgrade();
      const event = (
        await fixture.pool.query(
          'SELECT languages, translations FROM event WHERE id=$1',
          [seed.event.id],
        )
      ).rows[0];
      // 0097 adds the DE/EN default; 0101 narrows this text-free legacy event.
      expect(event).toEqual({ languages: ['de'], translations: {} });
    } finally {
      await fixture.cleanup();
    }
  });
  it('defaults legacy events to DE/EN, persists explicit configuration and translation status, and rejects invalid DB values', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const orgIds: string[] = [];
    try {
      for (let i = 0; i < 2; i++) {
        const [org] = await db
          .insert(organizations)
          .values({
            slug: 'event-languages-' + crypto.randomUUID(),
            name: 'Language test',
            timezone: 'Europe/Berlin',
            locale: 'de',
          })
          .returning();
        orgIds.push(org!.id);
      }
      const context = (id: string) =>
        createRequestContext({
          deploymentMode: 'community',
          organizationId: organizationId(id),
          permissions: new Set(['event:read', 'event:write', 'class:write']),
          capabilities: new Set(),
          correlationId: 'event-languages',
        });
      const ctx = context(orgIds[0]!);
      const foreign = context(orgIds[1]!);
      const repo = createEventRepository(db);
      const legacy = await repo.create!(ctx, input);
      expect(legacy.languages).toEqual(['de', 'en']);
      expect(legacy.translations).toEqual({});
      const translations = {
        name: {
          en: { status: 'reviewed' as const, text: 'English name' },
          cs: { status: 'missing' as const },
        },
        arrivalNotes: {
          pl: { status: 'machine-review-pending' as const, text: 'Przyjazd' },
        },
      };
      expect(
        await repo.update!(ctx, legacy.id, {
          languages: ['de', 'en', 'cs', 'pl'],
          translations,
        }),
      ).toMatchObject({
        name: input.name,
        languages: ['de', 'en', 'cs', 'pl'],
        translations,
      });
      await repo.update!(ctx, legacy.id, { organizerName: 'Unrelated edit' });
      expect(await repo.getById(ctx, legacy.id)).toMatchObject({
        name: input.name,
        languages: ['de', 'en', 'cs', 'pl'],
        translations,
      });
      expect(await repo.getById(foreign, legacy.id)).toBeNull();
      expect(
        await repo.update!(foreign, legacy.id, { languages: ['en'] }),
      ).toBeNull();
      expect((await repo.listByOrganization(ctx))[0]).toMatchObject({
        languages: ['de', 'en', 'cs', 'pl'],
        translations,
      });
      await db
        .update(events)
        .set({ status: 'open' })
        .where(eq(events.id, legacy.id));
      const publicEvent = await repo.getPublicBySlug!(
        ctx,
        legacy.slug,
        new Date(),
      );
      expect(publicEvent).toMatchObject({
        languages: ['de', 'en', 'cs', 'pl'],
      });
      expect(publicEvent).not.toHaveProperty('translations');
      for (const languages of [[], ['de', 'de'], ['fr'], ['de', null]]) {
        await expect(
          pool.query('UPDATE event SET languages = $1 WHERE id = $2', [
            languages,
            legacy.id,
          ]),
        ).rejects.toMatchObject({
          code: '23514',
          constraint: 'event_languages_check',
        });
      }
      await expect(
        pool.query(
          "UPDATE event SET languages = '{{de,en},{cs,pl}}'::text[] WHERE id = $1",
          [legacy.id],
        ),
      ).rejects.toThrow();
      expect((await repo.getById(ctx, legacy.id))?.languages).toEqual([
        'de',
        'en',
        'cs',
        'pl',
      ]);
      const setup = await createEventSetupRepository(db).createSetup(ctx, {
        event: {
          ...input,
          slug: 'setup-languages',
          languages: ['en'],
          translations,
        },
        classes: [
          {
            name: 'Original class',
            translations: { en: { status: 'draft', text: 'English class' } },
            code: 'L',
            vehicleType: 'car',
            sortOrder: 0,
            maxParticipants: null,
            closed: false,
            price: {
              classId: 'class:0',
              baseCents: 1000,
              additionalEntryAdjustmentCents: 0,
              earlyBirdDeadline: null,
              earlyBirdDiscountCents: 0,
            },
          },
        ],
        terms: [],
        actor: 'event-languages-test',
      });
      expect(setup).toMatchObject({ languages: ['en'], translations });
      const classes = createEventClassRepository(db);
      const [klass] = await classes.listByEvent(ctx, setup.id);
      expect(klass).toMatchObject({
        name: 'Original class',
        translations: { en: { status: 'draft', text: 'English class' } },
      });
      await db
        .update(events)
        .set({ status: 'open' })
        .where(eq(events.id, setup.id));
      const publicSetup = await repo.getPublicBySlug!(
        ctx,
        setup.slug,
        new Date(),
      );
      expect(publicSetup).not.toHaveProperty('translations');
      expect(publicSetup?.classes[0]).not.toHaveProperty('translations');
      const forms = createRegistrationFormMethods({
        db,
        options: {},
        canonicalOrigin: staticCanonicalOrigin(
          'https://language-test.example.test',
        ),
        hashToken: (token) => token,
      });
      const form = await forms.getForm(ctx, setup.slug);
      expect(form?.event.languages).toEqual(['en']);
      expect(
        (await forms.getPreviewForm(ctx, setup.slug))?.event.languages,
      ).toEqual(['en']);
      for (const languages of [['de'], ['de', 'en'], ['cs', 'pl']] as const) {
        await repo.update!(ctx, setup.id, { languages: [...languages] });
        expect((await forms.getForm(ctx, setup.slug))?.event.languages).toEqual(
          languages,
        );
      }
      expect(form?.classes[0]).not.toHaveProperty('translations');
      await classes.update(ctx, setup.id, klass!.id, {
        translations: { cs: { status: 'missing' } },
      });
      expect((await classes.listByEvent(ctx, setup.id))[0]).toMatchObject({
        name: 'Original class',
        translations: { cs: { status: 'missing' } },
      });
    } finally {
      for (const id of orgIds) {
        await db
          .delete(eventConsentTermsAudit)
          .where(eq(eventConsentTermsAudit.organizationId, id));
        await db
          .delete(eventClassPricingRules)
          .where(eq(eventClassPricingRules.organizationId, id));
        await db
          .delete(eventClasses)
          .where(eq(eventClasses.organizationId, id));
        await db.delete(events).where(eq(events.organizationId, id));
        await db.delete(organizations).where(eq(organizations.id, id));
      }
      await pool.end();
    }
  });
});
