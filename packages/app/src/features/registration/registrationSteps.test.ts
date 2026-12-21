import { describe, expect, it } from 'vitest';
import {
  defaultRegistrationFormConfig,
  standardRegistrationForm,
} from '@nennbox/contracts';
import { emptyVehicle, type FormPayload } from './RegistrationDomain.js';
import {
  registrationLocaleStep,
  registrationSteps,
} from './registrationSteps.js';

const payload = (): FormPayload => ({
  organization: { name: 'Club', contactEmail: null },
  event: {
    id: 'event',
    slug: 'demo',
    name: 'Demo',
    startsOn: '2030-01-01',
    registrationClosesAt: null,
    organizerName: null,
    organizerAddress: null,
    arrivalNotes: null,
    paddockNotes: null,
  },
  form: standardRegistrationForm,
  currency: 'EUR',
  pricing: [],
  classes: [
    {
      id: 'tour',
      name: 'Touring',
      code: 'T',
      vehicleType: 'car',
      closed: false,
      passengerMode: 'optional',
    },
    {
      id: 'solo',
      name: 'Solo',
      code: 'S',
      vehicleType: 'car',
      closed: false,
      passengerMode: 'none',
    },
  ],
  registrationSettings: {
    sharedContactEmail: 'allowed',
    minimumAge: null,
    guardianRequiredBelowAge: 18,
    maximumClassesPerGroup: 8,
  },
  registrationFormConfig: {
    ...defaultRegistrationFormConfig,
    fields: {
      ...defaultRegistrationFormConfig.fields,
      bloodGroup: { state: 'optional' },
      emergencyContact: { state: 'optional' },
    },
    features: { ...defaultRegistrationFormConfig.features, passenger: true },
  },
  consents: ['terms', 'health'].flatMap((key) =>
    (['de', 'en'] as const).map((language) => ({
      key,
      version: 'v1',
      language,
      text: key,
      hash: 'a'.repeat(64),
    })),
  ),
});
const vehicle = (classId = 'tour') => ({ ...emptyVehicle(), classId });
const ids = (
  form: FormPayload,
  vehicles = [vehicle()],
  locale: 'de' | 'en' = 'de',
) => registrationSteps(form, vehicles, locale).map((step) => step.id);

describe('redesigned registration steps', () => {
  it.each(['de', 'en'] as const)(
    'builds the full seven-step flow in %s with payment in review',
    (locale) => {
      const form = payload();
      form.onlinePaymentAvailable = true;
      expect(ids(form, [vehicle()], locale)).toEqual([
        'start',
        'driver',
        'vehicles',
        'passenger',
        'health',
        'consent',
        'review',
      ]);
      expect(
        registrationSteps(form, [vehicle()], locale).every(
          (step) => step.title[locale],
        ),
      ).toBe(true);
    },
  );

  it('omits passenger when no selected class allows one, including no selection', () => {
    for (const vehicles of [[], [vehicle('')], [vehicle('solo')]]) {
      expect(ids(payload(), vehicles)).toEqual([
        'start',
        'driver',
        'vehicles',
        'health',
        'consent',
        'review',
      ]);
    }
  });

  it('includes passenger for any eligible entry even before opting in', () => {
    expect(ids(payload(), [vehicle('solo'), vehicle()])).toContain('passenger');
    const form = payload();
    form.classes[0]!.passengerMode = 'required';
    expect(ids(form)).toContain('passenger');
    form.registrationFormConfig.features.passenger = false;
    expect(ids(form)).not.toContain('passenger');
  });

  it('omits health when all health fields are hidden', () => {
    const form = payload();
    form.registrationFormConfig.fields.bloodGroup.state = 'hidden';
    form.registrationFormConfig.fields.emergencyContact.state = 'hidden';
    expect(ids(form)).not.toContain('health');
  });

  it.each(['bloodGroup', 'emergencyContact'] as const)(
    'includes health when only %s is visible and health consent exists',
    (key) => {
      const form = payload();
      form.registrationFormConfig.fields.bloodGroup.state = 'hidden';
      form.registrationFormConfig.fields.emergencyContact.state = 'hidden';
      form.registrationFormConfig.fields[key].state = 'optional';
      expect(ids(form)).toContain('health');
    },
  );

  it('omits health when no health consent exists despite visible health fields', () => {
    const form = payload();
    form.consents = form.consents.filter((term) => term.key !== 'health');
    expect(ids(form)).not.toContain('health');
  });

  it('omits consent when no terms are available in the active locale', () => {
    const form = payload();
    form.consents = form.consents.filter((term) => term.language === 'de');
    expect(ids(form, [vehicle()], 'de')).toContain('consent');
    expect(ids(form, [vehicle()], 'en')).not.toContain('consent');
  });

  it('keeps only essential steps when optional sections do not apply', () => {
    const form = payload();
    form.consents = [];
    form.registrationFormConfig.fields.bloodGroup.state = 'hidden';
    form.registrationFormConfig.fields.emergencyContact.state = 'hidden';
    expect(ids(form, [vehicle('solo')])).toEqual([
      'start',
      'driver',
      'vehicles',
      'review',
    ]);
  });

  it.each(['required', 'optional', 'hidden'] as const)(
    'preserves driver fields while respecting birth-date state %s',
    (state) => {
      const form = payload();
      form.registrationFormConfig.fields.dateOfBirth.state = state;
      const driver = registrationSteps(form, [vehicle()], 'de').find(
        (step) => step.id === 'driver',
      )!;
      const birth = driver.fields.find((field) => field.key === 'dateOfBirth');
      if (state === 'hidden') expect(birth).toBeUndefined();
      else expect(birth?.required).toBe(state === 'required');
      for (const field of standardRegistrationForm.steps
        .find((step) => step.id === 'driver')!
        .fields.filter((field) => field.key !== 'dateOfBirth')) {
        expect(driver.fields).toContainEqual(field);
      }
    },
  );
});

describe('locale-dependent navigation', () => {
  it('keeps driver visible when the language changes', () => {
    expect(registrationLocaleStep(payload(), [vehicle()], 'en', 'driver')).toBe(
      1,
    );
  });
  it('maps review by ID when a language has no health text', () => {
    const form = payload();
    form.consents = form.consents.filter(
      (term) => term.language !== 'en' || term.key !== 'health',
    );
    const next = registrationSteps(form, [vehicle()], 'en');
    const index = registrationLocaleStep(form, [vehicle()], 'en', 'review');
    expect(next[index]?.id).toBe('review');
    expect(index).toBe(next.length - 1);
  });
  it('falls back to the start when the active health step no longer exists', () => {
    const form = payload();
    form.consents = form.consents.filter((term) => term.key !== 'health');
    expect(registrationLocaleStep(form, [vehicle()], 'en', 'health')).toBe(0);
  });
});
