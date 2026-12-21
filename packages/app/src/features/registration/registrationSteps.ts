import type { StandardRegistrationForm } from '@nennbox/contracts';
import {
  vehicleExtras,
  type FormPayload,
  type VehicleEntry,
} from './RegistrationDomain.js';

type Step = StandardRegistrationForm['steps'][number];
export function registrationSteps(
  payload: FormPayload,
  vehicles: VehicleEntry[],
  locale: 'de' | 'en',
): Step[] {
  const step = (
    id: string,
    de: string,
    en: string,
    fields: Step['fields'] = [],
  ): Step => ({ id, title: { de, en }, fields });
  const driver = payload.form.steps.find((item) => item.id === 'driver');
  const steps = [
    step('start', 'Start & Klasse', 'Start & class'),
    step(
      'driver',
      'Fahrer',
      'Driver',
      (driver?.fields ?? [])
        .filter(
          (field) =>
            field.key !== 'dateOfBirth' ||
            payload.registrationFormConfig.fields.dateOfBirth.state !==
              'hidden',
        )
        .map((field) =>
          field.key === 'dateOfBirth'
            ? {
                ...field,
                required:
                  payload.registrationFormConfig.fields.dateOfBirth.state ===
                  'required',
              }
            : field,
        ),
    ),
    step('vehicles', 'Fahrzeug', 'Vehicle'),
  ];
  if (
    vehicles.some(
      (vehicle) =>
        vehicleExtras(payload, vehicle.classId).passengerMode !== 'none',
    )
  )
    steps.push(step('passenger', 'Beifahrer', 'Co-driver'));
  if (
    payload.consents.some(
      (term) => term.key === 'health' && term.language === locale,
    ) &&
    ['bloodGroup', 'emergencyContact'].some(
      (key) =>
        payload.registrationFormConfig.fields[
          key as 'bloodGroup' | 'emergencyContact'
        ].state !== 'hidden',
    )
  )
    steps.push(step('health', 'Notfall & Gesundheit', 'Emergency & health'));
  if (payload.consents.some((term) => term.language === locale))
    steps.push(step('consent', 'Bestätigungen', 'Confirmations'));
  steps.push(step('review', 'Zahlung & Übersicht', 'Payment & review'));
  return steps;
}

/** Preserve the active logical step when language-dependent steps move. */
export function registrationLocaleStep(
  payload: FormPayload,
  vehicles: VehicleEntry[],
  locale: 'de' | 'en',
  currentId: string,
): number {
  return Math.max(
    0,
    registrationSteps(payload, vehicles, locale).findIndex(
      (step) => step.id === currentId,
    ),
  );
}
