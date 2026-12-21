import { describe, expect, it, vi } from 'vitest';
import type { FormEvent } from 'react';
import { registrationValidationCatalogs, translate } from '@nennbox/contracts';
import { translations } from './registrationTranslations.js';
import { createRegistrationActions } from './RegistrationActions.js';
import type { RegistrationModel } from './RegistrationModel.js';

describe('registration validation catalog migration', () => {
  it('preserves the original German messages verbatim', () => {
    expect(registrationValidationCatalogs.de.messages).toEqual({
      retry: 'Bitte prüfe deine Angaben und versuche es erneut.',
      minAge: 'Das Mindestalter dieser Organisation ist noch nicht erreicht.',
      consentUnavailable:
        'Die Anmeldung ist nicht verfügbar, weil für diese Veranstaltung kein Einwilligungstext hinterlegt ist.',
      emailError: 'Bitte gib eine gültige E-Mail-Adresse ein.',
      passengerRequired: 'Für diese Klasse ist ein Beifahrer erforderlich.',
      requiredConsent: 'Bitte bestätige alle erforderlichen Bedingungen.',
    });
  });

  it.each(['de', 'en'] as const)(
    'uses the migrated messages in the existing %s form dictionary',
    (locale) => {
      for (const key of Object.keys(
        registrationValidationCatalogs.de.messages,
      ) as Array<keyof typeof registrationValidationCatalogs.de.messages>)
        expect(translations[locale][key]).toBe(
          translate(registrationValidationCatalogs, locale, key),
        );
    },
  );

  it.each(['de', 'en'] as const)(
    'still blocks missing required consent in %s, before advancing and before submitting',
    async (locale) => {
      for (const step of [2, 3]) {
        const setError = vi.fn();
        const setStep = vi.fn();
        const setSubmitting = vi.fn();
        const model = {
          step,
          steps: [
            { id: 'driver' },
            { id: 'vehicles' },
            { id: 'consent' },
            { id: 'review' },
          ],
          locale,
          t: translations[locale],
          accepted: {},
          values: {},
          payload: {
            registrationSettings: { minimumAge: null },
            consents: [
              {
                key: 'participation',
                version: 'v1',
                language: locale,
                required: true,
              },
            ],
          },
          setError,
          setStep,
          setSubmitting,
        } as unknown as RegistrationModel;
        await createRegistrationActions(model, 'org', 'event').submit({
          preventDefault: vi.fn(),
        } as unknown as FormEvent<HTMLFormElement>);
        expect(setError).toHaveBeenLastCalledWith(
          locale === 'de'
            ? 'Bitte bestätige alle erforderlichen Bedingungen.'
            : 'Please accept all required terms.',
        );
        expect(setStep).not.toHaveBeenCalled();
        expect(setSubmitting).not.toHaveBeenCalled();
      }
    },
  );
});
