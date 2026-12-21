import type {
  ChangeRightKey,
  DistinctParticipantViolation,
} from '@nennbox/contracts';
import type { Entry, PortalChanges } from './driverPortalTypes.js';
import {
  distinctParticipantErrors,
  distinctParticipantMessages,
} from '../registration/distinctParticipantErrors.js';

export function portalDistinctErrors(
  entry: Entry,
  draft: PortalChanges,
  locale: keyof typeof distinctParticipantMessages,
  violations: DistinctParticipantViolation[] = [],
) {
  const current = { ...entry.values, ...draft };
  const nameParts = entry.driverName.trim().split(/\s+/u);
  const contact = current.emergencyContact;
  const identity = {
    driver: {
      firstName:
        typeof current.firstName === 'string'
          ? current.firstName
          : (nameParts[0] ?? ''),
      lastName:
        typeof current.lastName === 'string'
          ? current.lastName
          : nameParts.slice(1).join(' '),
      phone: typeof current.phone === 'string' ? current.phone : null,
    },
    emergencyContact: contact && typeof contact === 'object' ? contact : null,
  };
  const errors = distinctParticipantErrors(identity, locale);
  const messages = distinctParticipantMessages[locale];
  const driverName = violations.includes('passengerMatchesDriver')
    ? messages.passengerMatchesDriver
    : undefined;
  const emergencyName =
    errors.emergencyName ??
    (violations.includes('passengerMatchesEmergencyContact')
      ? messages.passengerMatchesEmergencyContact
      : violations.includes('emergencyContactMatchesDriver')
        ? messages.emergencyContactMatchesDriver
        : undefined);
  const emergencyPhone =
    errors.emergencyPhone ??
    (violations.includes('emergencyPhoneMatchesDriver')
      ? messages.emergencyPhoneMatchesDriver
      : undefined);
  return {
    ...errors,
    driverName,
    emergencyName,
    emergencyPhone,
    invalid: errors.invalid || violations.length > 0,
  };
}

export function portalDistinctFieldError(
  key: ChangeRightKey,
  errors: ReturnType<typeof portalDistinctErrors>,
  relevantChange: boolean,
  fields: ChangeRightKey[],
): { error: string } | Record<string, never> {
  if (!relevantChange) return {};
  const error =
    key === 'phone'
      ? errors.emergencyPhone
      : key === 'firstName' || key === 'lastName'
        ? (errors.driverName ??
          (!fields.includes('emergencyContact')
            ? errors.emergencyName
            : undefined))
        : undefined;
  return error ? { error } : {};
}
