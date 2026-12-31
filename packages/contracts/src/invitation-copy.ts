import { teamRoles, type TeamRole as MembershipRole } from './team.js';

const english: Record<MembershipRole, { label: string; description: string }> =
  {
    admin: {
      label: 'Administrator',
      description:
        'Manages everything, including the team, settings and payments.',
    },
    office: {
      label: 'Entry office',
      description:
        'Processes and approves entries, checks documents and scrutineering, and writes messages, without managing payments or settings.',
    },
    cashier: {
      label: 'Cashier',
      description:
        'Records payments, sends reminders and issues refunds; sees payers and group entries, but no health or personal details.',
    },
    scrutineer: {
      label: 'On-site scrutineer',
      description:
        'Handles technical scrutineering and liability waivers; can read entries but cannot approve them.',
    },
    viewer: {
      label: 'Read only',
      description:
        'Can view information but cannot make changes or access settings.',
    },
  };
/** An administrator limited to events manages those events, not the club itself. */
const scopedAdmin = {
  de: 'Verwaltet die zugeordneten Veranstaltungen vollständig, ohne Verein, Team und Vereinseinstellungen.',
  en: 'Fully manages the assigned events, without the club, the team and club settings.',
};
export function invitationRoleCopy(
  role: MembershipRole,
  locale: 'de' | 'en',
  eventScoped = false,
) {
  const copy = locale === 'en' ? english[role] : teamRoles[role];
  return eventScoped && role === 'admin'
    ? { ...copy, description: scopedAdmin[locale] }
    : copy;
}
export function invitationTeamLabel(name: string, locale: 'de' | 'en') {
  return locale === 'en' ? `The team at ${name}` : `Das Team von ${name}`;
}
