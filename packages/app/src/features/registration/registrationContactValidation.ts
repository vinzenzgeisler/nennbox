import { RegistrationContactFieldsSchema } from '@nennbox/contracts';
export function contactFormatError(
  value: string,
  kind: 'phone' | 'postalCode',
  locale: 'de' | 'en',
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return;
  const valid = RegistrationContactFieldsSchema.safeParse({
    [kind]: value,
  }).success;
  if (valid) return;
  return kind === 'phone'
    ? locale === 'de'
      ? 'Bitte gib eine gültige Telefonnummer ein.'
      : 'Please enter a valid phone number.'
    : locale === 'de'
      ? 'Bitte gib eine gültige Postleitzahl ein.'
      : 'Please enter a valid postal code.';
}
