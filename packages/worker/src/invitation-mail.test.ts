import { describe, expect, it } from 'vitest';
import { membershipRoles } from '@nennbox/core';
import { invitationRoleCopy } from '@nennbox/contracts';
import { defaultMailTemplate, renderMailTemplate } from './mail.js';

describe('invitation mail information', () => {
  for (const locale of ['de', 'en'] as const) {
    it.each(membershipRoles)('explains %s in ' + locale, (role) => {
      const copy = invitationRoleCopy(role, locale);
      const mail = renderMailTemplate(
        defaultMailTemplate('team-invitation', locale),
        'team-invitation',
        {
          organizationName: 'MSC Beispiel',
          invitedBy: 'Eva Beispiel',
          role,
          expiresAt: '2027-01-03T12:00:00Z',
          linkUrl: 'https://club.example/invitation#token=opaque',
        },
        {
          locale,
          branding: { name: 'MSC Beispiel', logoUrl: 'cid:club-logo@nennbox' },
        },
      );
      expect(mail.subject).toBe(
        locale === 'de'
          ? 'Eva Beispiel lädt dich zu MSC Beispiel bei NENNBOX ein'
          : 'Eva Beispiel invites you to MSC Beispiel on NENNBOX',
      );
      expect(mail.text).toContain(copy.label);
      expect(mail.text).toContain(copy.description);
      expect(mail.text).toContain('2027');
      expect(mail.html).toContain('cid:club-logo@nennbox');
      expect(mail.html).toContain(
        locale === 'de' ? 'Einladung annehmen' : 'Accept invitation',
      );
      expect(mail.html).toContain('mso-padding-alt:14px 22px');
    });
    it('uses the team fallback for legacy invitations in ' + locale, () => {
      const mail = renderMailTemplate(
        defaultMailTemplate('team-invitation', locale),
        'team-invitation',
        { role: 'viewer', linkUrl: 'https://club.example/invitation' },
        { locale, branding: { name: 'MSC Beispiel' } },
      );
      expect(mail.subject).toContain(
        locale === 'de'
          ? 'Das Team von MSC Beispiel'
          : 'The team at MSC Beispiel',
      );
    });
  }
  it.each([
    ['de', 'Zugang nur zu: Frühjahrslauf, Herbstlauf.'],
    ['en', 'Access limited to: Frühjahrslauf, Herbstlauf.'],
  ] as const)(
    'names the assigned events in %s and escapes them in HTML',
    (locale, line) => {
      const mail = renderMailTemplate(
        defaultMailTemplate('team-invitation', locale),
        'team-invitation',
        {
          role: 'office',
          eventNames: 'Frühjahrslauf\nHerbstlauf',
          linkUrl: 'https://club.example/invitation',
        },
        { locale, branding: { name: 'MSC Beispiel' } },
      );
      expect(mail.text).toContain(line);
      expect(mail.html).toContain(line);
      const whole = renderMailTemplate(
        defaultMailTemplate('team-invitation', locale),
        'team-invitation',
        { role: 'office', linkUrl: 'https://club.example/invitation' },
        { locale, branding: { name: 'MSC Beispiel' } },
      );
      expect(whole.text).not.toMatch(/Zugang nur|Access limited/);
      const injected = renderMailTemplate(
        defaultMailTemplate('team-invitation', locale),
        'team-invitation',
        {
          role: 'office',
          eventNames: '<b>Lauf</b>',
          linkUrl: 'https://x.example/i',
        },
        { locale, branding: { name: 'MSC' } },
      );
      expect(injected.html).not.toContain('<b>Lauf');
    },
  );
  it('escapes inviter and club values and prevents injected subject headers', () => {
    const mail = renderMailTemplate(
      defaultMailTemplate('team-invitation', 'de'),
      'team-invitation',
      {
        organizationName: '<MSC>',
        invitedBy: '<Eva>\r\nBcc: other',
        role: 'admin',
        linkUrl: 'https://club.example/invitation',
      },
    );
    expect(mail.html).toContain('&lt;MSC&gt;');
    expect(mail.html).not.toContain('<Eva>');
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });
});
