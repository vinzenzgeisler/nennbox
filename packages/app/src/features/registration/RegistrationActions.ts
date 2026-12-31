import { createRegistrationDraftActions } from './registrationDraftActions.js';
import type { FormEvent } from 'react';
import {
  PublicRegistrationRequestSchema,
  RegistrationContactFieldsSchema,
} from '@nennbox/contracts';
import type { RegistrationModel } from './RegistrationModel.js';
import {
  nullIfEmpty,
  numberOrNull,
  entryExtras,
} from './RegistrationDomain.js';
import { asked, contactPayload } from './RegistrationPayloadFields.js';
import type { RegistrationSubmissionResult } from './completeRegistrationPayment.js';
import { createPaymentActions } from './registrationPaymentActions.js';
import { hasMissingRequiredConsent } from './registrationConsentValidation.js';
import { distinctInvalidStep } from './distinctParticipantErrors.js';

export function createRegistrationActions(
  model: RegistrationModel,
  organizationId: string,
  eventSlug: string,
) {
  const {
    step,
    steps,
    formRef,
    setStep,
    setError,
    payload,
    age,
    t,
    accepted,
    setSubmitting,
    submissionId,
    locale,
    values,
    guardianRequired,
    customAnswers,
    vehicles,
  } = model;
  const invalidPeopleStep = () =>
    distinctInvalidStep(
      values,
      vehicles,
      payload!,
      locale,
      steps[step]?.id,
      steps,
    );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (model.preview) {
      if (step < steps.length - 1) setStep(step + 1);
      return;
    }
    if (model.submitted || model.submitting) return;
    if (step < steps.length - 1) {
      if (
        steps[step]?.id === 'consent' &&
        hasMissingRequiredConsent(payload!.consents, accepted, locale)
      ) {
        setError(t.requiredConsent);
        return;
      }
      if (formRef.current && !formRef.current.reportValidity()) return;
      if (
        steps[step]?.id === 'driver' &&
        !RegistrationContactFieldsSchema.safeParse(
          contactPayload(values, payload!.registrationFormConfig, false),
        ).success
      ) {
        setError(t.retry);
        return;
      }
      const invalidStep = invalidPeopleStep();
      if (invalidStep !== null) {
        setStep(invalidStep);
        return;
      }
      setStep(step + 1);
      setError('');
      return;
    }
    setError('');
    if (
      payload!.registrationSettings.minimumAge !== null &&
      (!values.dateOfBirth || age < payload!.registrationSettings.minimumAge)
    ) {
      setStep(steps.findIndex((item) => item.id === 'driver'));
      setError(t.minAge);
      return;
    }
    if (hasMissingRequiredConsent(payload!.consents, accepted, locale)) {
      setError(t.requiredConsent);
      return;
    }
    const invalidStep = invalidPeopleStep();
    if (invalidStep !== null) {
      setStep(invalidStep);
      return;
    }
    setSubmitting(true);
    const request = {
      submissionId,
      formVersion: payload!.form.version,
      language: locale,
      eventSlug,
      person: {
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        dateOfBirth: asked(payload!.registrationFormConfig, 'dateOfBirth')
          ? nullIfEmpty(values.dateOfBirth)
          : null,
        ...(asked(payload!.registrationFormConfig, 'country') && values.country
          ? { country: values.country }
          : {}),
        ...contactPayload(
          values,
          payload!.registrationFormConfig,
          payload!.consents.some(
            (item) =>
              item.key === 'health' &&
              accepted[`${item.key}:${item.version}:${item.language}`] === true,
          ),
        ),
        ...(guardianRequired
          ? {
              guardianName: values.guardianName,
              guardianEmail: values.guardianEmail,
            }
          : {}),
      },
      customAnswers,
      entries: vehicles.map((item) => {
        const extras = entryExtras(payload!, item);
        return {
          classId: item.classId,
          requestedStartNumber: asked(
            payload!.registrationFormConfig,
            'requestedStartNumber',
          )
            ? item.requestedStartNumber || null
            : null,
          passenger: extras.hasPassenger
            ? {
                firstName: item.passengerFirstName,
                lastName: item.passengerLastName,
                email: nullIfEmpty(item.passengerEmail),
              }
            : null,
          spareVehicle: extras.hasSpareVehicle
            ? {
                make: item.spareVehicleMake,
                model: item.spareVehicleModel,
                year: item.spareVehicleYear
                  ? Number(item.spareVehicleYear)
                  : null,
                registration: nullIfEmpty(item.spareVehicleRegistration),
              }
            : null,
          vehicle: {
            make: item.make,
            model: item.model,
            year: item.year ? Number(item.year) : null,
            registration: item.registration || null,
            displacementCc: asked(
              payload!.registrationFormConfig,
              'displacement',
            )
              ? numberOrNull(item.displacementCc)
              : null,
            transponderNumber: asked(
              payload!.registrationFormConfig,
              'transponderNumber',
            )
              ? nullIfEmpty(item.transponderNumber ?? '')
              : null,
            vehiclePassNumber: asked(
              payload!.registrationFormConfig,
              'vehiclePassNumber',
            )
              ? nullIfEmpty(item.vehiclePassNumber ?? '')
              : null,
            cylinders: asked(payload!.registrationFormConfig, 'cylinders')
              ? numberOrNull(item.cylinders)
              : null,
            ownerName: asked(payload!.registrationFormConfig, 'owner')
              ? nullIfEmpty(item.ownerName)
              : null,
            history: asked(payload!.registrationFormConfig, 'history')
              ? nullIfEmpty(item.history)
              : null,
          },
        };
      }),
      consents: payload!.consents
        .filter(
          (item) =>
            item.language === locale &&
            accepted[`${item.key}:${item.version}:${item.language}`] === true,
        )
        .map((item) => ({
          key: item.key,
          version: item.version,
          hash: item.hash,
          accepted: true as const,
        })),
    };
    const parsed = PublicRegistrationRequestSchema.safeParse(request);
    if (!parsed.success) {
      setSubmitting(false);
      setError(t.retry);
      return;
    }
    try {
      const response = await fetch(
        `/public/organizations/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventSlug)}/registration/submissions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(parsed.data),
        },
      );
      if (!response.ok) throw new Error();
      const result = (await response.json()) as RegistrationSubmissionResult;
      model.setSubmissionResult(result);
      startPayment(result);
    } catch {
      setError(t.retry);
    } finally {
      setSubmitting(false);
    }
  }

  const { startPayment } = createPaymentActions(model);
  return {
    submit,
    ...createRegistrationDraftActions(model, organizationId, eventSlug),
  };
}
export type RegistrationActions = ReturnType<typeof createRegistrationActions>;
