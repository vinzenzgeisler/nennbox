import { invitationRoleCopy, invitationTeamLabel } from '@nennbox/contracts';
import { isMembershipRole } from '@nennbox/core';

export const invitationMailContract = [
  'linkUrl',
  'role',
  'organizationName',
  'invitedBy',
  'expiresAt',
  'roleDescription',
] as const;
export const invitationMailCopy = {
  de: {
    subject: '{{invitedBy}} lädt dich zu {{organizationName}} bei NENNBOX ein',
    text: '{{invitedBy}} hat dich zu {{organizationName}} als {{role}} eingeladen. {{roleDescription}} Gültig bis: {{expiresAt}}. Einladung annehmen: {{linkUrl}}',
    html: '<p>{{invitedBy}} hat dich zu {{organizationName}} als <strong>{{role}}</strong> eingeladen.</p><p>{{roleDescription}}</p><p>Gültig bis: {{expiresAt}}</p><p><a href="{{linkUrl}}">Einladung annehmen</a></p>',
  },
  en: {
    subject: '{{invitedBy}} invites you to {{organizationName}} on NENNBOX',
    text: '{{invitedBy}} invited you to {{organizationName}} as {{role}}. {{roleDescription}} Valid until: {{expiresAt}}. Accept invitation: {{linkUrl}}',
    html: '<p>{{invitedBy}} invited you to {{organizationName}} as <strong>{{role}}</strong>.</p><p>{{roleDescription}}</p><p>Valid until: {{expiresAt}}</p><p><a href="{{linkUrl}}">Accept invitation</a></p>',
  },
};
export function invitationMailValues(
  values: Record<string, string>,
  locale: 'de' | 'en',
  organizationName?: string,
): Record<string, string> {
  const name = values.organizationName || organizationName || 'NENNBOX';
  const roleKey = values.role ?? '';
  const role = isMembershipRole(roleKey)
    ? invitationRoleCopy(roleKey, locale)
    : null;
  const expiry = values.expiresAt ? new Date(values.expiresAt) : null;
  return {
    ...values,
    organizationName: name,
    invitedBy: values.invitedBy || invitationTeamLabel(name, locale),
    role: role?.label ?? roleKey,
    roleDescription: role?.description ?? '',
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
