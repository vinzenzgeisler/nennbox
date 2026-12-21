import { validateDistinctParticipants } from '@nennbox/contracts';
import { distinctParticipantCatalogs } from '@nennbox/contracts';
import {
  entryExtras,
  fieldState,
  type FormPayload,
  type VehicleEntry,
} from './RegistrationDomain.js';

export const distinctParticipantMessages = {
  de: distinctParticipantCatalogs.de.messages,
  en: distinctParticipantCatalogs.en.messages,
  cs: distinctParticipantCatalogs.cs.messages,
  pl: distinctParticipantCatalogs.pl.messages,
} as const;

type Participant = {
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
};
type Emergency = { name?: string | null; phone?: string | null };

export function distinctParticipantErrors(
  input: {
    driver: Participant;
    emergencyContact?: Emergency | null;
    passenger?: Participant | null;
  },
  locale: keyof typeof distinctParticipantMessages,
) {
  const violations = validateDistinctParticipants(input);
  const messages = distinctParticipantMessages[locale];
  return {
    emergencyName: violations.includes('emergencyContactMatchesDriver')
      ? messages.emergencyContactMatchesDriver
      : undefined,
    emergencyPhone: violations.includes('emergencyPhoneMatchesDriver')
      ? messages.emergencyPhoneMatchesDriver
      : undefined,
    passengerName: violations.includes('passengerMatchesDriver')
      ? messages.passengerMatchesDriver
      : violations.includes('passengerMatchesEmergencyContact')
        ? messages.passengerMatchesEmergencyContact
        : undefined,
    invalid: violations.length > 0,
  };
}

/** Use the same effective, visible form values for rendering and submission. */
export function registrationDistinctErrors(
  values: {
    firstName: string;
    lastName: string;
    phone: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
  },
  vehicles: VehicleEntry[],
  payload: FormPayload,
  locale: keyof typeof distinctParticipantMessages,
) {
  const identity = {
    driver: {
      firstName: values.firstName,
      lastName: values.lastName,
      phone:
        fieldState(payload.registrationFormConfig, 'phone') === 'hidden'
          ? null
          : values.phone,
    },
    emergencyContact:
      fieldState(payload.registrationFormConfig, 'emergencyContact') ===
      'hidden'
        ? null
        : {
            name: values.emergencyContactName,
            phone: values.emergencyContactPhone,
          },
  };
  const contactErrors = distinctParticipantErrors(identity, locale);
  const passengerErrors = vehicles.map((vehicle) =>
    entryExtras(payload, vehicle).hasPassenger
      ? distinctParticipantErrors(
          {
            ...identity,
            passenger: {
              firstName: vehicle.passengerFirstName,
              lastName: vehicle.passengerLastName,
            },
          },
          locale,
        ).passengerName
      : undefined,
  );
  return {
    contactErrors,
    passengerErrors,
    invalid: contactErrors.invalid || passengerErrors.some(Boolean),
  };
}

export function distinctInvalidStep(
  values: Parameters<typeof registrationDistinctErrors>[0],
  vehicles: VehicleEntry[],
  payload: FormPayload,
  locale: keyof typeof distinctParticipantMessages,
  stepId: string | undefined,
  steps?: { id: string }[],
): number | null {
  const { contactErrors, passengerErrors } = registrationDistinctErrors(
    values,
    vehicles,
    payload,
    locale,
  );
  if (
    contactErrors.invalid &&
    (!steps || stepId === 'health' || stepId === 'review')
  )
    return steps ? steps.findIndex((item) => item.id === 'health') : 0;
  if (
    stepId !== 'driver' &&
    passengerErrors.some(Boolean) &&
    (!steps ||
      stepId === 'passenger' ||
      stepId === 'health' ||
      stepId === 'review')
  )
    return steps ? steps.findIndex((item) => item.id === 'passenger') : 1;
  return null;
}
