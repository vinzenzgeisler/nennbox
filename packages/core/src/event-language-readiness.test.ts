import { describe, expect, it } from 'vitest';
import { evaluateEventOpenReadiness, openEvent } from './event-opening.js';
import { organizationId } from './context.js';
import type { Event } from './events.js';

const languages = ['de', 'en', 'cs', 'pl'] as const;
const classes = [{ id: 'class', closed: false }];
const prices = [{ classId: 'class' }];
const participation = languages.map((language) => ({
  key: 'participation',
  language,
  text: 'Authored ' + language,
}));
const ready = (terms: typeof participation, offered = [...languages]) =>
  evaluateEventOpenReadiness({ classes, prices, terms, languages: offered });

describe('exact-language event legal readiness', () => {
  it.each(languages)(
    'requires the actual %s participation text without another-language fallback',
    (language) => {
      expect(ready(participation, [language])).toEqual({
        ready: true,
        issues: [],
      });
      expect(
        ready(
          participation.filter((term) => term.language !== language),
          [language],
        ).issues,
      ).toEqual(['participation-terms-required']);
      expect(
        ready(
          participation.map((term) =>
            term.language === language ? { ...term, text: ' ' } : term,
          ),
          [language],
        ).ready,
      ).toBe(false);
    },
  );
  it('requires every required key in every offered language, but not optional media', () => {
    const terms = [
      ...participation,
      { key: 'privacy', language: 'de' as const, text: 'Datenschutz' },
    ];
    expect(ready(terms, ['de', 'en']).ready).toBe(false);
    expect(ready(terms, ['de']).ready).toBe(true);
    expect(
      evaluateEventOpenReadiness({
        classes,
        prices,
        languages: ['de', 'en'],
        terms: [
          ...participation,
          { key: 'media', language: 'de', text: 'Photos', required: false },
        ],
      }).ready,
    ).toBe(true);
  });
  it('retains complete legacy DE/EN and single-language DE/EN behavior', () => {
    const terms = participation.filter(
      (term) => term.language === 'de' || term.language === 'en',
    );
    expect(evaluateEventOpenReadiness({ classes, prices, terms })).toEqual({
      ready: true,
      issues: [],
    });
    for (const language of ['de', 'en'] as const)
      expect(
        ready(
          terms.filter((term) => term.language === language),
          [language],
        ).ready,
      ).toBe(true);
    expect(
      evaluateEventOpenReadiness({ classes, prices, terms: terms.slice(0, 1) })
        .ready,
    ).toBe(false);
  });
  it('uses the stored offered list when opening, before any transition', async () => {
    let writes = 0;
    const current: Event = {
      id: 'event',
      organizationId: organizationId('org'),
      name: 'Event',
      slug: 'event',
      startsOn: '2027-01-01',
      endsOn: '2027-01-01',
      status: 'draft',
      languages: ['en'],
      registrationOpensAt: null,
      registrationClosesAt: null,
      openedAt: null,
      closedAt: null,
      archivedAt: null,
    };
    const ctx = {
      organizationId: current.organizationId,
      deploymentMode: 'community' as const,
      permissions: new Set(['event:write']),
      capabilities: new Set<string>(),
      correlationId: 'language-readiness',
    };
    const result = await openEvent(ctx, current.id, {
      events: {
        getById: async () => current,
        listByOrganization: async () => [],
        transition: async () => {
          writes++;
          return current;
        },
      },
      classes: {
        listByEvent: async () => [],
        create: async () => {
          throw new Error('unused');
        },
        update: async () => null,
      },
      pricing: {
        listByEvent: async () => [],
        upsert: async () => {
          throw new Error('unused');
        },
      },
      consents: {
        get: async () => [
          {
            key: 'participation',
            language: 'de',
            text: 'Regeln',
            version: '1',
            hash: 'a'.repeat(64),
          },
        ],
      },
    });
    expect(result.status).toBe('not-ready');
    if (result.status === 'not-ready')
      expect(result.issues).toContain('participation-terms-required');
    expect(writes).toBe(0);
  });
});
