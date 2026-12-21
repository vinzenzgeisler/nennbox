import type { Entry, PortalChanges } from './driverPortalTypes.js';
import {
  distinctParticipantErrors,
  distinctParticipantMessages,
} from '../registration/distinctParticipantErrors.js';

export function portalDistinctErrors(
  entry: Entry,
  draft: PortalChanges,
  locale: keyof typeof distinctParticipantMessages,
) {
  const current = { ...entry.values, ...draft };
  const driverName = entry.driverName.trim().split(/\s+/u);
  const contact = current.emergencyContact;
  return distinctParticipantErrors(
    {
      driver: {
        firstName:
          typeof current.firstName === 'string'
            ? current.firstName
            : (driverName[0] ?? ''),
        lastName:
          typeof current.lastName === 'string'
            ? current.lastName
            : driverName.slice(1).join(' '),
        phone: typeof current.phone === 'string' ? current.phone : null,
      },
      emergencyContact: contact && typeof contact === 'object' ? contact : null,
    },
    locale,
  );
}
