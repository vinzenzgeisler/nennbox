import { invitationRoleCopy, invitationTeamLabel } from '@nennbox/contracts';
import { isMembershipRole } from '@nennbox/core';

export const invitationMailContract = [
  'linkUrl',
  'role',
  'organizationName',
  'invitedBy',
  'expiresAt',
  'roleDescription',
  'scopeLine',
] as const;
export const invitationMailCopy = {
  de: {
    subject: '{{invitedBy}} lädt dich zu {{organizationName}} bei NENNBOX ein',
    text: '{{invitedBy}} hat dich zu {{organizationName}} als {{role}} eingeladen. {{roleDescription}}{{scopeLine}} Gültig bis: {{expiresAt}}. Einladung annehmen: {{linkUrl}}',
    html: '<p>{{invitedBy}} hat dich zu {{organizationName}} als <strong>{{role}}</strong> eingeladen.</p><p>{{roleDescription}}{{scopeLine}}</p><p>Gültig bis: {{expiresAt}}</p><p><a href="{{linkUrl}}">Einladung annehmen</a></p>',
  },
  en: {
    subject: '{{invitedBy}} invites you to {{organizationName}} on NENNBOX',
    text: '{{invitedBy}} invited you to {{organizationName}} as {{role}}. {{roleDescription}}{{scopeLine}} Valid until: {{expiresAt}}. Accept invitation: {{linkUrl}}',
    html: '<p>{{invitedBy}} invited you to {{organizationName}} as <strong>{{role}}</strong>.</p><p>{{roleDescription}}{{scopeLine}}</p><p>Valid until: {{expiresAt}}</p><p><a href="{{linkUrl}}">Accept invitation</a></p>',
  },
};
export function invitationMailValues(
  values: Record<string, string>,
  locale: 'de' | 'en',
  organizationName?: string,
): Record<string, string> {
  const name = values.organizationName || organizationName || 'NENNBOX';
  const roleKey = values.role ?? '';
  const names = (values.eventNames ?? '').split('\n').filter(Boolean);
  const role = isMembershipRole(roleKey)
    ? invitationRoleCopy(roleKey, locale, names.length > 0)
    : null;
  const expiry = values.expiresAt ? new Date(values.expiresAt) : null;
  return {
    ...values,
    organizationName: name,
    invitedBy: values.invitedBy || invitationTeamLabel(name, locale),
    role: role?.label ?? roleKey,
    roleDescription: role?.description ?? '',
    scopeLine: names.length
      ? (locale === 'de' ? ' Zugang nur zu: ' : ' Access limited to: ') +
        names.join(', ') +
        '.'
      : '',
    expiresAt:
      expiry && Number.isFinite(expiry.getTime())
        ? new Intl.DateTimeFormat(locale, {
            dateStyle: 'long',
            timeStyle: 'short',
            timeZone: 'Europe/Berlin',
          }).format(expiry) + ' (Europe/Berlin)'
        : locale === 'de'
          ? 'siehe Einladungslink'
          : 'see invitation link',
  };
}
