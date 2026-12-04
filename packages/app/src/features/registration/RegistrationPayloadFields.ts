import type { RegistrationModel } from './RegistrationModel.js';
import { fieldState, nullIfEmpty } from './RegistrationDomain.js';

type Config = RegistrationModel['payload']['registrationFormConfig'];
/** A field the event no longer asks for is never sent, even if an older draft still holds a value. */
export const asked = (config: Config, key: keyof Config['fields']) =>
  fieldState(config, key) !== 'hidden';
/** Health data (blood group, emergency contact) exists only with the event's health consent. */
export const hasHealthConsent = (
  consents: RegistrationModel['payload']['consents'],
  locale: string,
) => consents.some((item) => item.key === 'health' && item.language === locale);
/** The form never asks for health fields when the event has no health consent for this language. */
export function withoutUnconsentedHealthFields(
  payload: RegistrationModel['payload'],
  locale: string,
): RegistrationModel['payload'] {
  if (hasHealthConsent(payload.consents, locale)) return payload;
  const fields = payload.registrationFormConfig.fields;
  return {
    ...payload,
    registrationFormConfig: {
      ...payload.registrationFormConfig,
      fields: {
        ...fields,
        bloodGroup: { ...fields.bloodGroup, state: 'hidden' },
        emergencyContact: { ...fields.emergencyContact, state: 'hidden' },
      },
    },
  };
}
export const contactPayload = (
  values: RegistrationModel['values'],
  config: Config,
  healthAccepted = true,
) => ({
  phone: asked(config, 'phone') ? nullIfEmpty(values.phone) : null,
  bloodGroup:
    healthAccepted && asked(config, 'bloodGroup')
      ? nullIfEmpty(values.bloodGroup)
      : null,
  licenseNumber: asked(config, 'licenseNumber')
    ? nullIfEmpty(values.licenseNumber)
    : null,
  street: asked(config, 'street') ? nullIfEmpty(values.street) : null,
  postalCode: asked(config, 'postalCode')
    ? nullIfEmpty(values.postalCode)
    : null,
  city: asked(config, 'city') ? nullIfEmpty(values.city) : null,
  emergencyContactName:
    healthAccepted && asked(config, 'emergencyContact')
      ? nullIfEmpty(values.emergencyContactName)
      : null,
  emergencyContactPhone:
    healthAccepted && asked(config, 'emergencyContact')
      ? nullIfEmpty(values.emergencyContactPhone)
      : null,
  publicationPreference: asked(config, 'publicationPreference')
    ? values.publicationPreference || null
    : null,
});
