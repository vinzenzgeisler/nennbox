import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { legalTemplateVersion, openEvent } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createEventRepository, createEventClassRepository } from './events.js';
import { createEventClassPricingRepository } from './payments/billing-invoices.js';
import { createEventConsentRepository } from './event-consent.js';
import { createLegalTextRepository } from './legal-texts.js';
import { loadSetupChecklist } from './event-overview-figures.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const locales = ['de', 'en', 'cs', 'pl'] as const;
const term = (language: (typeof locales)[number], key = 'participation') => {
  const text = 'Authored ' + key + ' ' + language;
  return {
    key,
    language,
    text,
    version: '1',
    required: true,
    hash: createHash('sha256').update(text).digest('hex'),
  };
};

describe.skipIf(!url)('persisted exact-language event readiness', () => {
  it.each(locales)(
    'checks stored %s language and required legal keys before opening',
    async (language) => {
      const { db, pool } = await createDatabase(url!);
      const s = await seedPaths(db, pool, 'readiness-109h-' + language);
      try {
        const ctx = {
          ...s.ctx,
          permissions: new Set([...s.ctx.permissions, 'organization:update']),
        };
        const pricing = createEventClassPricingRepository(db);
        await pricing.upsert(ctx, s.event.id, {
          classId: s.klass.id,
          baseCents: 2500,
          additionalEntryAdjustmentCents: 0,
          earlyBirdDeadline: null,
          earlyBirdDiscountCents: 0,
        });
        const legal = createLegalTextRepository(db);
        for (const kind of ['privacy', 'terms'] as const)
          await legal.adopt(ctx, kind, {
            templateVersion: legalTemplateVersion,
            text: 'Original ' + kind,
          });
        const terms = locales
          .filter((locale) => locale !== language)
          .map((locale) => term(locale));
        const persist = async (texts: ReturnType<typeof term>[]) => {
          await pool.query(
            "UPDATE event SET status='draft', languages=$2 WHERE id=$1",
            [s.event.id, [language]],
          );
          await createEventConsentRepository(db).update(
            ctx,
            s.event.id,
            texts,
            'test-109h',
          );
        };
        const open = () =>
          openEvent(ctx, s.event.id, {
            events: createEventRepository(db),
            classes: createEventClassRepository(db),
            pricing,
            consents: createEventConsentRepository(db),
          });
        const legalReady = async () =>
          (await loadSetupChecklist(db, s.org.id, s.event.id)).find(
            (item) => item.key === 'legal',
          )?.done;
        await persist(terms);
        expect(await legalReady()).toBe(false);
        expect(await open()).toEqual({
          status: 'not-ready',
          issues: ['participation-terms-required'],
        });
        expect(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM event_lifecycle_audit WHERE event_id=$1',
              [s.event.id],
            )
          ).rows[0].n,
        ).toBe(0);
        const wrongLanguage = language === 'de' ? 'en' : 'de';
        await persist([
          ...terms,
          term(language),
          term(wrongLanguage, 'privacy-event'),
        ]);
        expect(await legalReady()).toBe(false);
        expect((await open()).status).toBe('not-ready');
        await persist([
          ...terms,
          term(language),
          term(wrongLanguage, 'privacy-event'),
          term(language, 'privacy-event'),
        ]);
        expect(await legalReady()).toBe(true);
        expect((await open()).status).toBe('opened');
        const stored = (
          await pool.query(
            'SELECT languages,consent_terms,status FROM event WHERE id=$1',
            [s.event.id],
          )
        ).rows[0];
        expect(stored.languages).toEqual([language]);
        expect(
          stored.consent_terms.find(
            (row: { key: string; language: string }) =>
              row.key === 'participation' && row.language === language,
          ),
        ).toEqual(term(language));
        expect(stored.status).toBe('open');
      } finally {
        // Adopted legal versions are immutable, as in legal-provider-activation.integration.test.ts.
        // Their isolated organization remains in the disposable integration database.
        await pool.end();
      }
    },
  );
  it('keeps the existing default DE/EN list and full authored terms untouched', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'readiness-legacy-109h');
    try {
      const consents = [term('de'), term('en')];
      await pool.query(
        "UPDATE event SET status='draft',consent_terms=$2 WHERE id=$1",
        [s.event.id, JSON.stringify(consents)],
      );
      const pricing = createEventClassPricingRepository(db);
      await pricing.upsert(s.ctx, s.event.id, {
        classId: s.klass.id,
        baseCents: 1000,
        additionalEntryAdjustmentCents: 0,
        earlyBirdDeadline: null,
        earlyBirdDiscountCents: 0,
      });
      expect(
        (
          await openEvent(s.ctx, s.event.id, {
            events: createEventRepository(db),
            classes: createEventClassRepository(db),
            pricing,
            consents: createEventConsentRepository(db),
          })
        ).status,
      ).toBe('opened');
      const stored = (
        await pool.query(
          'SELECT languages,consent_terms FROM event WHERE id=$1',
          [s.event.id],
        )
      ).rows[0];
      expect(stored).toEqual({
        languages: ['de', 'en'],
        consent_terms: consents,
      });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});
