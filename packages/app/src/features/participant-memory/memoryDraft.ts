import type { RegistrationDraft } from '@nennbox/contracts';
import { emptyVehicle } from '../registration/RegistrationDomain.js';

export type MemoryTaken = {
  driver: Record<string, unknown>;
  vehicles: { id: string; values: Record<string, unknown> }[];
};
const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';
/** Explicit allowlist: never spread third-party or health fields into a new form. */
export function memoryDraft(taken: MemoryTaken): RegistrationDraft {
  const driver = taken.driver;
  return {
    firstName: text(driver.firstName),
    lastName: text(driver.lastName),
    email: '',
    dateOfBirth: text(driver.dateOfBirth),
    country: text(driver.country),
    phone: text(driver.phone),
    street: text(driver.street),
    postalCode: text(driver.postalCode),
    city: text(driver.city),
    licenseNumber: text(driver.licenseNumber),
    guardianName: '',
    guardianEmail: '',
    bloodGroup: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    publicationPreference: '',
    vehicles: taken.vehicles.slice(0, 8).map(({ values }) => ({
      ...emptyVehicle(),
      make: text(values.make),
      model: text(values.model),
      year: text(values.year),
      registration: text(values.registration),
      displacementCc: text(values.displacementCc),
      cylinders: text(values.cylinders),
      transponderNumber: text(values.transponderNumber),
      vehiclePassNumber: text(values.vehiclePassNumber),
      ownerName: text(values.ownerName),
    })),
    accepted: {},
    customAnswers: {},
  };
}
