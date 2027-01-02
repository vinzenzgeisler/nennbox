import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { participantLocales } from '@nennbox/contracts';
import { matchAcceptedTerms } from './consent-terms.js';
import { toAdminConsent } from './entry-admin-consents.js';

const text = 'Original legal text';
const hash = createHash('sha256').update(text).digest('hex');
describe('passenger consent locale evidence', () => {
  it.each(participantLocales)(
    'matches and projects the exact %s language',
    (language) => {
      const term = { key: 'participation', version: '1', text, hash, language };
      const accepted = [{ key: term.key, version: term.version, hash }];
      expect(matchAcceptedTerms([term], accepted, language)).toEqual({
        terms: [term],
      });
      const foreign = language === 'de' ? 'en' : 'de';
      expect(matchAcceptedTerms([term], accepted, foreign)).toEqual({
        error: 'terms-mismatch',
      });
      expect(
        toAdminConsent({
          key: term.key,
          version: term.version,
          language,
          textHash: hash,
          textSnapshot: text,
          acceptedAt: new Date('2027-01-01T00:00:00Z'),
          terms: [term],
        }),
      ).toMatchObject({ language, text });
    },
  );
  it('does not silently relabel unknown evidence as German', () => {
    expect(() =>
      toAdminConsent({
        key: 'x',
        version: '1',
        language: 'fr',
        textHash: hash,
        acceptedAt: new Date(),
        terms: [],
      }),
    ).toThrow();
  });
});
