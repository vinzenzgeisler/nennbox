import {
  Field,
  FormGrid,
  FormSection,
  FormWide,
  SelectField,
} from '@nennbox/ui';
import { BLOOD_GROUPS } from '@nennbox/contracts';
import type { RegistrationFormConfig } from '@nennbox/contracts';
import {
  fieldState,
  type DriverContact,
  type translations,
} from './RegistrationDomain.js';

type Words = (typeof translations)[keyof typeof translations];

/** Driver contact data the event asks for; hidden fields are not rendered at all. */
export function RegistrationContactFields({
  config,
  values,
  onChange,
  t,
  errors,
}: {
  config: RegistrationFormConfig;
  values: DriverContact;
  onChange: (patch: Partial<DriverContact>) => void;
  t: Words;
  errors?: {
    emergencyName?: string | undefined;
    emergencyPhone?: string | undefined;
  };
}) {
  const state = (key: keyof RegistrationFormConfig['fields']) =>
    fieldState(config, key);
  const set = (key: keyof DriverContact) => (value: string) =>
    onChange({ [key]: value });
  const text = (
    key: Exclude<keyof DriverContact, 'publicationPreference'>,
    field: keyof RegistrationFormConfig['fields'],
    type: 'text' | 'tel' = 'text',
  ) =>
    state(field) !== 'hidden' && (
      <Field
        label={t[key]}
        type={type}
        {...(key === 'street'
          ? { placeholder: 'Musterstraße 12' }
          : key === 'postalCode'
            ? { placeholder: '12345' }
            : {})}
        {...(field === 'phone'
          ? { hint: t.phoneHint }
          : field === 'street' || field === 'postalCode' || field === 'city'
            ? { hint: t.optionalHint }
            : {})}
        required={state(field) === 'required'}
        maxLength={key === 'street' ? 200 : key === 'postalCode' ? 20 : 100}
        value={values[key]}
        onChange={(event) => set(key)(event.target.value)}
      />
    );
  const emergency = state('emergencyContact');
  return (
    <FormGrid variant="registration">
      <FormWide>
        <FormSection title={t.address} variant="registration">
          <FormGrid variant="registration-address">
            {text('street', 'street')}
            {text('postalCode', 'postalCode')}
            {text('city', 'city')}
            {state('country') !== 'hidden' && (
              <SelectField
                label={t.country}
                required={state('country') === 'required'}
                value={values.country}
                onChange={(event) => set('country')(event.target.value)}
              >
                <option value="">{t.countryNotGiven}</option>
                <option value="DE">{t.germany}</option>
                <option value="AT">{t.austria}</option>
                <option value="CH">{t.switzerland}</option>
              </SelectField>
            )}
          </FormGrid>
        </FormSection>
      </FormWide>
      {state('bloodGroup') !== 'hidden' && (
        <SelectField
          label={t.bloodGroup}
          required={state('bloodGroup') === 'required'}
          value={values.bloodGroup}
          onChange={(event) => set('bloodGroup')(event.target.value)}
        >
          <option value="">{t.countryNotGiven}</option>
          {BLOOD_GROUPS.map((group) => (
            <option key={group} value={group}>
              {group}
            </option>
          ))}
        </SelectField>
      )}
      {text('licenseNumber', 'licenseNumber')}
      {emergency !== 'hidden' && (
        <FormWide>
          <FormSection title={t.emergencyContact} variant="registration">
            <FormGrid variant="registration">
              <Field
                label={t.emergencyContactName}
                {...(errors?.emergencyName
                  ? { error: errors.emergencyName }
                  : {})}
                aria-label={`${t.emergencyContact} · ${t.emergencyContactName}`}
                required={
                  emergency === 'required' ||
                  Boolean(values.emergencyContactPhone)
                }
                maxLength={200}
                value={values.emergencyContactName}
                onChange={(event) =>
                  set('emergencyContactName')(event.target.value)
                }
              />
              <Field
                label={t.emergencyContactPhone}
                {...(errors?.emergencyPhone
                  ? { error: errors.emergencyPhone }
                  : {})}
                aria-label={`${t.emergencyContact} · ${t.emergencyContactPhone}`}
                type="tel"
                required={
                  emergency === 'required' ||
                  Boolean(values.emergencyContactName)
                }
                maxLength={40}
                placeholder="+49 151 0000000"
                value={values.emergencyContactPhone}
                onChange={(event) =>
                  set('emergencyContactPhone')(event.target.value)
                }
              />
            </FormGrid>
          </FormSection>
        </FormWide>
      )}
    </FormGrid>
  );
}

export function RegistrationPublicationField({
  config,
  values,
  onChange,
  t,
}: {
  config: RegistrationFormConfig;
  values: DriverContact;
  onChange: (patch: Partial<DriverContact>) => void;
  t: Words;
}) {
  const state = fieldState(config, 'publicationPreference');
  if (state === 'hidden') return null;
  return (
    <SelectField
      label={t.publicationPreference}
      required={state === 'required'}
      value={values.publicationPreference}
      onChange={(event) => {
        const value = event.target.value;
        if (
          value === '' ||
          value === 'name_visible' ||
          value === 'initials' ||
          value === 'hidden'
        )
          onChange({ publicationPreference: value });
      }}
    >
      <option value="">{t.publicationNotGiven}</option>
      <option value="name_visible">{t.publicationNameVisible}</option>
      <option value="initials">{t.publicationInitials}</option>
      <option value="hidden">{t.publicationHidden}</option>
    </SelectField>
  );
}

export function RegistrationPhoneField({
  config,
  values,
  onChange,
  t,
}: {
  config: RegistrationFormConfig;
  values: DriverContact;
  onChange: (patch: Partial<DriverContact>) => void;
  t: Words;
}) {
  if (fieldState(config, 'phone') === 'hidden') return null;
  return (
    <Field
      label={t.phone}
      type="tel"
      hint={t.phoneHint}
      required={fieldState(config, 'phone') === 'required'}
      maxLength={100}
      value={values.phone}
      onChange={(event) => onChange({ phone: event.target.value })}
    />
  );
}
