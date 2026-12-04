import type { ChangeRightKey } from '@nennbox/contracts';

export const portalFieldLabels: Record<ChangeRightKey, string> = {
  firstName: 'Vorname',
  lastName: 'Nachname',
  dateOfBirth: 'Geburtsdatum',
  country: 'Land (Ländercode)',
  phone: 'Telefon',
  street: 'Straße',
  postalCode: 'Postleitzahl',
  city: 'Ort',
  emergencyContact: 'Notfallkontakt',
  licenseNumber: 'Lizenznummer',
  bloodGroup: 'Blutgruppe',
  make: 'Marke',
  model: 'Modell',
  year: 'Baujahr',
  displacement: 'Hubraum (ccm)',
  cylinders: 'Zylinder',
  transponderNumber: 'Transpondernummer',
  vehiclePassNumber: 'Fahrzeugpassnummer',
  owner: 'Eigentümer',
  history: 'Fahrzeughistorie',
};
export const numericFields = new Set<ChangeRightKey>([
  'year',
  'displacement',
  'cylinders',
]);
export const isHealthField = (key: ChangeRightKey) =>
  key === 'bloodGroup' || key === 'emergencyContact';
export function displayChangeValue(value: unknown): string {
  if (value == null || value === '') return '–';
  if (typeof value === 'object' && 'name' in value && 'phone' in value)
    return [value.name, value.phone].filter(Boolean).join(', ') || '–';
  return String(value);
}
