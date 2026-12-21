import { Field } from '../../shared/registration-fields/index.js';
import type { StandardRegistrationForm } from '@nennbox/contracts';
import type { RegistrationModel } from './RegistrationModel.js';

type DriverField = StandardRegistrationForm['steps'][number]['fields'][number];

export function RegistrationDriverField({
  field,
  locale,
  value,
  onChange,
  error,
}: {
  field: DriverField;
  locale: 'de' | 'en';
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field
      label={field.label[locale]}
      type={field.type}
      {...(error ? { error } : {})}
      maxLength={
        field.type === 'email' ? 254 : field.type === 'text' ? 100 : undefined
      }
      autoComplete={
        field.key === 'firstName'
          ? 'given-name'
          : field.key === 'lastName'
            ? 'family-name'
            : field.key === 'email'
              ? 'email'
              : 'bday'
      }
      {...(field.key === 'email'
        ? {
            hint:
              locale === 'de'
                ? 'Nach dem Absenden senden wir hierhin den Bestätigungslink.'
                : 'We will send the confirmation link here after submission.',
          }
        : {})}
      required={field.required}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function driverFieldValue(
  values: RegistrationModel['values'],
  key: string,
): string {
  switch (key) {
    case 'firstName':
      return values.firstName;
    case 'lastName':
      return values.lastName;
    case 'email':
      return values.email;
    case 'dateOfBirth':
      return values.dateOfBirth;
    default:
      return '';
  }
}

export function updateDriverField(
  values: RegistrationModel['values'],
  key: string,
  value: string,
): RegistrationModel['values'] {
  switch (key) {
    case 'firstName':
      return { ...values, firstName: value };
    case 'lastName':
      return { ...values, lastName: value };
    case 'email':
      return { ...values, email: value };
    case 'dateOfBirth':
      return { ...values, dateOfBirth: value };
    default:
      return values;
  }
}
