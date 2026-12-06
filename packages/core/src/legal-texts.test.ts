import { describe, expect, it } from 'vitest';
import {
  legalTemplateVersion,
  legalTextKinds,
  renderLegalTemplate,
} from './legal-texts.js';

describe('legal templates', () => {
  for (const language of ['de', 'en'] as const) {
    for (const kind of legalTextKinds) {
      it(`renders ${kind} in ${language} without invented MSC facts or unresolved inputs`, () => {
        for (const context of [
          { name: 'Rennverein', language },
          {
            name: 'Rennverein',
            language,
            address: 'Clubstraße 1',
            contactEmail: 'info@club.test',
            eventName: 'Sommerfahrt',
            eventDate: '2027-06-05',
            smtpProvider: 'Example Mail',
            hostingOperator: 'Example Host',
            stripeEnabled: true,
            participantRetentionMonths: 18,
          },
        ]) {
          const text = renderLegalTemplate(kind, context);
          expect(text).toContain(context.name);
          expect(text).not.toMatch(
            /MSC|Oberlausitz|Peter Liersch|Oderwitz|eu-central-1|AWS|undefined|null|\{[^}]+\}/,
          );
          expect(text.length).toBeGreaterThan(100);
        }
      });
    }
  }
  it('reflects configured retention and includes only enabled payment provider', () => {
    const c = {
      name: 'Verein',
      participantRetentionMonths: 18,
      hostingOperator: 'Host AG',
      smtpProvider: 'Mail AG',
    };
    const text = renderLegalTemplate('privacy', c);
    expect(text).toContain('18 Monate');
    expect(text).toContain('14 Tage');
    expect(text).toContain('24 Monaten');
    expect(text).toContain('zehn volle Kalenderjahre');
    expect(text).toContain('sechs volle Kalenderjahre');
    expect(text).toContain('Host AG');
    expect(text).toContain('Mail AG');
    expect(text).toContain('30 Tagen');
    expect(text).toContain('Rechnungsempfängers');
    expect(text).toContain('nicht umgeschrieben');
    expect(
      renderLegalTemplate('privacy', {
        ...c,
        imapHost: 'imap.club.test',
        imapMailbox: 'Replies',
      }),
    ).toContain('imap.club.test, Postfach Replies');
    expect(text).not.toContain('Stripe');
    expect(
      renderLegalTemplate('privacy', { ...c, stripeEnabled: true }),
    ).toContain('Stripe');
    expect(() =>
      renderLegalTemplate('privacy', { ...c, participantRetentionMonths: 999 }),
    ).toThrow();
    expect(legalTemplateVersion).toBe('2026-12-05.1');
  });
  it('rejects unresolved placeholders in tenant data instead of publishing them', () => {
    expect(() =>
      renderLegalTemplate('privacy', { name: '{{club}}' }),
    ).toThrow();
  });
  it('keeps free text plain: markup is escaped by the consuming UI, not evaluated here', () => {
    expect(
      renderLegalTemplate('privacy', { name: '<script>alert(1)</script>' }),
    ).toContain('<script>alert(1)</script>');
  });
});
