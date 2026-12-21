// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import {
  distinctParticipantErrors,
  distinctParticipantMessages,
} from './distinctParticipantErrors.js';
import { RegistrationContactFields } from './RegistrationContactFields.js';
import { RegistrationVehicleExtras } from './RegistrationVehicleExtras.js';
import { emptyVehicle } from './RegistrationDomain.js';
import { translations } from './registrationTranslations.js';
import { createRegistrationActions } from './RegistrationActions.js';
import type { RegistrationModel } from './RegistrationModel.js';
import type { FormEvent } from 'react';

const container = document.createElement('div');
document.body.append(container);
const root = createRoot(container);
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
afterEach(async () => {
  await act(async () => root.render(null));
});

it('provides a translated error for each collision in four languages', () => {
  for (const locale of ['de', 'en', 'cs', 'pl'] as const) {
    const errors = distinctParticipantErrors(
      {
        driver: { firstName: 'Ada', lastName: 'Lovelace', phone: '+49 123' },
        emergencyContact: { name: 'Ada Lovelace', phone: '0049 123' },
        passenger: { firstName: 'Ada', lastName: 'Lovelace' },
      },
      locale,
    );
    expect(errors).toEqual({
      emergencyName:
        distinctParticipantMessages[locale].emergencyContactMatchesDriver,
      emergencyPhone:
        distinctParticipantMessages[locale].emergencyPhoneMatchesDriver,
      passengerName: distinctParticipantMessages[locale].passengerMatchesDriver,
      invalid: true,
    });
    expect(
      distinctParticipantErrors(
        {
          driver: { firstName: 'Ada', lastName: 'Lovelace' },
          emergencyContact: { name: 'Grace Hopper' },
          passenger: { firstName: 'Grace', lastName: 'Hopper' },
        },
        locale,
      ).passengerName,
    ).toBe(
      distinctParticipantMessages[locale].passengerMatchesEmergencyContact,
    );
  }
});

it('renders and clears field-local registration errors when the values change', async () => {
  const config = {
    ...defaultRegistrationFormConfig,
    fields: {
      ...defaultRegistrationFormConfig.fields,
      emergencyContact: { state: 'optional' as const },
    },
  };
  const values = {
    phone: '+49 123',
    emergencyContactName: 'Ada Lovelace',
    emergencyContactPhone: '0049 123',
  };
  const errors = (name: string, phone: string) =>
    distinctParticipantErrors(
      {
        driver: { firstName: 'Ada', lastName: 'Lovelace', phone: values.phone },
        emergencyContact: { name, phone },
      },
      'en',
    );
  await act(async () =>
    root.render(
      <RegistrationContactFields
        config={config}
        values={{
          ...values,
          ...{
            street: '',
            postalCode: '',
            city: '',
            country: '',
            bloodGroup: '',
            licenseNumber: '',
            publicationPreference: '',
          },
        }}
        onChange={() => {}}
        t={translations.en}
        errors={errors(
          values.emergencyContactName,
          values.emergencyContactPhone,
        )}
      />,
    ),
  );
  await act(async () => {
    container
      .querySelectorAll('input')
      .forEach((input) => input.dispatchEvent(new Event('blur')));
  });
  expect(
    container
      .querySelector<HTMLInputElement>(
        'input[aria-label="Emergency contact · Name"]',
      )
      ?.getAttribute('aria-invalid'),
  ).toBe('true');
  expect(
    container
      .querySelector<HTMLInputElement>(
        'input[aria-label="Emergency contact · Phone"]',
      )
      ?.getAttribute('aria-invalid'),
  ).toBe('true');
  await act(async () =>
    root.render(
      <RegistrationContactFields
        config={config}
        values={{
          ...values,
          emergencyContactName: 'Grace Hopper',
          emergencyContactPhone: '+49 999 123',
          street: '',
          postalCode: '',
          city: '',
          country: '',
          bloodGroup: '',
          licenseNumber: '',
          publicationPreference: '',
        }}
        onChange={() => {}}
        t={translations.en}
        errors={errors('Grace Hopper', '+49 999 123')}
      />,
    ),
  );
  expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
  await act(async () =>
    root.render(
      <RegistrationVehicleExtras
        vehicle={{
          ...emptyVehicle(),
          passengerEnabled: true,
          passengerFirstName: 'Ada',
          passengerLastName: 'Lovelace',
        }}
        passengerMode="optional"
        spareVehicle={false}
        onChange={() => {}}
        t={translations.en}
        passengerError={distinctParticipantMessages.en.passengerMatchesDriver}
      />,
    ),
  );
  await act(async () => {
    container
      .querySelectorAll('input')
      .forEach((input) => input.dispatchEvent(new Event('blur')));
  });
  expect(
    container
      .querySelector<HTMLInputElement>(
        'input[aria-label="Co-driver last name"]',
      )
      ?.getAttribute('aria-invalid'),
  ).toBe('true');
  await act(async () =>
    root.render(
      <RegistrationVehicleExtras
        vehicle={{
          ...emptyVehicle(),
          passengerEnabled: true,
          passengerFirstName: 'Grace',
          passengerLastName: 'Hopper',
        }}
        passengerMode="optional"
        spareVehicle={false}
        onChange={() => {}}
        t={translations.en}
      />,
    ),
  );
  expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
});

it('blocks advancing an entry with a duplicate passenger and advances once corrected', async () => {
  const setStep = vi.fn();
  const vehicle = {
    ...emptyVehicle(),
    classId: 'tour',
    passengerEnabled: true,
    passengerFirstName: 'Ada',
    passengerLastName: 'Lovelace',
  };
  const model = {
    step: 3,
    steps: [
      { id: 'start' },
      { id: 'driver' },
      { id: 'vehicles' },
      { id: 'passenger' },
      { id: 'health' },
      { id: 'consent' },
      { id: 'review' },
    ],
    locale: 'en',
    values: {
      firstName: 'Ada',
      lastName: 'Lovelace',
      phone: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
    },
    payload: {
      registrationFormConfig: {
        ...defaultRegistrationFormConfig,
        features: {
          ...defaultRegistrationFormConfig.features,
          passenger: true,
        },
      },
      classes: [{ id: 'tour', passengerMode: 'optional' }],
      consents: [],
    },
    vehicles: [vehicle],
    setStep,
    setError: vi.fn(),
    formRef: { current: { reportValidity: () => true } },
  } as unknown as RegistrationModel;
  const event = {
    preventDefault: vi.fn(),
  } as unknown as FormEvent<HTMLFormElement>;
  await createRegistrationActions(model, 'org', 'event').submit(event);
  expect(setStep).toHaveBeenLastCalledWith(3);
  model.vehicles[0]!.passengerLastName = 'Hopper';
  await createRegistrationActions(model, 'org', 'event').submit(event);
  expect(setStep).toHaveBeenLastCalledWith(4);
});
