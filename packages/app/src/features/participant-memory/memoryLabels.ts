export const memoryLabels: Record<string, [string, string]> = {
  firstName: ['Vorname', 'First name'],
  lastName: ['Nachname', 'Last name'],
  dateOfBirth: ['Geburtsdatum', 'Date of birth'],
  country: ['Land', 'Country'],
  phone: ['Telefon', 'Phone'],
  street: ['Straße', 'Street'],
  postalCode: ['PLZ', 'Postal code'],
  city: ['Ort', 'City'],
  licenseNumber: ['Lizenznummer', 'Licence number'],
  licenseValidUntil: ['Lizenz gültig bis', 'Licence valid until'],
  make: ['Hersteller', 'Make'],
  model: ['Modell', 'Model'],
  year: ['Baujahr', 'Year'],
  registration: ['Kennzeichen', 'Registration'],
  vin: ['Fahrgestellnummer', 'VIN'],
  vehicleType: ['Fahrzeugart', 'Vehicle type'],
  displacementCc: ['Hubraum (cm³)', 'Displacement (cm³)'],
  cylinders: ['Zylinder', 'Cylinders'],
  transponderNumber: ['Transponder-Nr.', 'Transponder number'],
  vehiclePassNumber: ['Fahrzeugpass-Nr.', 'Vehicle pass number'],
  ownerName: ['Besitzer', 'Owner'],
};
const unsupportedFormFields = new Set([
  'vin',
  'vehicleType',
  'licenseValidUntil',
]);
export const safeMemoryFields = (
  fields: readonly { key: string; preview: string }[],
) =>
  fields.filter(
    (field) =>
      Object.hasOwn(memoryLabels, field.key) &&
      !unsupportedFormFields.has(field.key),
  );
