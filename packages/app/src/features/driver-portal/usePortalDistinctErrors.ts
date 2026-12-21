import { useState } from 'react';
import type {
  ChangeRightKey,
  ChangeValue,
  DistinctParticipantViolation,
} from '@nennbox/contracts';
import type {
  Entry,
  PortalChanges,
  PortalChangeActions,
} from './driverPortalTypes.js';
import { portalDistinctErrors } from './portalDistinctErrors.js';
import type { distinctParticipantMessages } from '../registration/distinctParticipantErrors.js';

export function usePortalDistinctErrors(
  entry: Entry,
  draft: PortalChanges,
  locale: keyof typeof distinctParticipantMessages,
) {
  const [violations, setViolations] = useState<DistinctParticipantViolation[]>(
    [],
  );
  return {
    liveErrors: portalDistinctErrors(entry, draft, locale),
    distinctErrors: portalDistinctErrors(entry, draft, locale, violations),
    clearDistinctError(key: ChangeRightKey, value: ChangeValue) {
      const contact =
        draft.emergencyContact === undefined
          ? entry.values?.emergencyContact
          : draft.emergencyContact;
      const part = (item: ChangeValue | undefined, field: 'name' | 'phone') =>
        item && typeof item === 'object' ? item[field] : null;
      const nameChanged =
        key === 'emergencyContact' &&
        part(contact, 'name') !== part(value, 'name');
      const phoneChanged =
        key === 'emergencyContact' &&
        part(contact, 'phone') !== part(value, 'phone');
      setViolations((previous) =>
        previous.filter((code) =>
          code === 'passengerMatchesDriver'
            ? !['firstName', 'lastName'].includes(key)
            : code === 'passengerMatchesEmergencyContact'
              ? !nameChanged
              : code === 'emergencyContactMatchesDriver'
                ? !nameChanged && !['firstName', 'lastName'].includes(key)
                : !phoneChanged && key !== 'phone',
        ),
      );
    },
    acceptDistinctResult(
      saved: Awaited<ReturnType<PortalChangeActions['save']>>,
    ) {
      if (saved === true) setViolations([]);
      else if (saved) setViolations(saved.violations);
      return saved === true;
    },
  };
}
