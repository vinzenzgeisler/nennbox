export type DistinctParticipantViolation =
  | 'emergencyContactMatchesDriver'
  | 'emergencyPhoneMatchesDriver'
  | 'passengerMatchesDriver'
  | 'passengerMatchesEmergencyContact';

type Name = {
  firstName?: string | null | undefined;
  lastName?: string | null | undefined;
};

type Contact = {
  name?: string | null | undefined;
  phone?: string | null | undefined;
};

export type DistinctParticipantsInput = {
  driver: Name & { phone?: string | null | undefined };
  emergencyContact?: Contact | null | undefined;
  passenger?: Name | null | undefined;
};

/** Compare spelling, not presentation: case, spacing and diacritics are irrelevant. */
const comparableName = (value: string | null | undefined): string =>
  (value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase();

const fullName = (value: Name): string =>
  value.firstName?.trim() && value.lastName?.trim()
    ? comparableName([value.firstName, value.lastName].join(' '))
    : '';

/** Ignore formatting, including the international dialling prefix's two spellings. */
const comparablePhone = (value: string | null | undefined): string => {
  const digits = (value ?? '').replace(/\D/gu, '');
  return digits.startsWith('00') ? digits.slice(2) : digits;
};

/** One rule for registration, later edits and passenger confirmation. Empty/incomplete names are not compared. */
export function validateDistinctParticipants({
  driver,
  emergencyContact,
  passenger,
}: DistinctParticipantsInput): DistinctParticipantViolation[] {
  const violations: DistinctParticipantViolation[] = [];
  const driverName = fullName(driver);
  const emergencyName = comparableName(emergencyContact?.name);
  const passengerName = passenger ? fullName(passenger) : '';

  if (driverName && emergencyName && driverName === emergencyName)
    violations.push('emergencyContactMatchesDriver');
  const driverPhone = comparablePhone(driver.phone);
  const emergencyPhone = comparablePhone(emergencyContact?.phone);
  if (driverPhone && emergencyPhone && driverPhone === emergencyPhone)
    violations.push('emergencyPhoneMatchesDriver');
  if (driverName && passengerName && driverName === passengerName)
    violations.push('passengerMatchesDriver');
  if (emergencyName && passengerName && emergencyName === passengerName)
    violations.push('passengerMatchesEmergencyContact');
  return violations;
}
