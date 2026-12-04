import { expect, it } from 'vitest';
import { defaultRegistrationFormConfig as defaults } from '@nennbox/contracts';
import {
  contactPayload,
  withoutUnconsentedHealthFields,
} from './RegistrationPayloadFields.js';
import type { RegistrationModel } from './RegistrationModel.js';

type Payload = RegistrationModel['payload'];
const term = (key: string) => ({
  key,
  version: '1',
  language: 'de',
  hash: 'a'.repeat(64),
  text: key,
  required: key === 'participation',
});
const payload = (keys: string[]) =>
  ({
    consents: keys.map(term),
    registrationFormConfig: defaults,
  }) as unknown as Payload;
const values = {
  phone: '',
  bloodGroup: '0+',
  licenseNumber: '',
  street: '',
  postalCode: '',
  city: '',
  emergencyContactName: 'Bernd',
  emergencyContactPhone: '+49 1',
  publicationPreference: '',
} as unknown as RegistrationModel['values'];

it('hides blood group and emergency contact when the event has no health consent', () => {
  const result = withoutUnconsentedHealthFields(
    payload(['participation']),
    'de',
  );
  const fields = result.registrationFormConfig.fields;
  expect(fields.bloodGroup.state).toBe('hidden');
  expect(fields.emergencyContact.state).toBe('hidden');
  expect(fields.phone.state).toBe(defaults.fields.phone.state);
});

it('keeps the configured health fields when a health consent exists', () => {
  const full = payload(['participation', 'health']);
  expect(withoutUnconsentedHealthFields(full, 'de')).toBe(full);
});

it('sends health values only after the health consent was accepted', () => {
  const config = {
    ...defaults,
    fields: {
      ...defaults.fields,
      bloodGroup: { state: 'optional' as const },
      emergencyContact: { state: 'optional' as const },
    },
  };
  const sent = contactPayload(values, config, true);
  expect(sent.bloodGroup).toBe('0+');
  expect(sent.emergencyContactName).toBe('Bernd');
  const withheld = contactPayload(values, config, false);
  expect(withheld.bloodGroup).toBeNull();
  expect(withheld.emergencyContactName).toBeNull();
  expect(withheld.emergencyContactPhone).toBeNull();
});
