import { adminFetch } from '../../auth.js';
import type { RegistrationSubmissionResult } from './completeRegistrationPayment.js';
import { useEffect, useRef, useState } from 'react';
import {
  StandardRegistrationFormSchema,
  RegistrationFormConfigSchema,
  defaultRegistrationFormConfig,
  EventLanguagesSchema,
  defaultEventLanguages,
  type RegistrationDraft,
} from '@nennbox/contracts';
import {
  emptyVehicle,
  translations,
  type FormPayload,
  type VehicleEntry,
} from './RegistrationDomain.js';
import { registrationLanguages } from './registrationLanguages.js';
export function useRegistrationState({
  organizationId,
  eventSlug,
  defaultLocale,
  initialDraft,
  preview = false,
  preserveDraftLanguage = false,
}: {
  organizationId: string;
  eventSlug: string;
  defaultLocale: string;
  initialDraft?: RegistrationDraft;
  preview?: boolean;
  preserveDraftLanguage?: boolean;
}) {
  const [locale, setLocale] = useState<'de' | 'en'>(
    defaultLocale.toLowerCase().startsWith('de') ? 'de' : 'en',
  );
  const t = translations[locale];
  const [payload, setPayload] = useState<FormPayload | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [formMissing, setFormMissing] = useState(false);
  const [loadRevision, setLoadRevision] = useState(0);
  const retryLoad = () => {
    setLoadError(false);
    setFormMissing(false);
    setLoadRevision((value) => value + 1);
  };
  const [step, setStep] = useState(0);
  const [values, setValues] = useState({
    firstName: initialDraft?.firstName ?? '',
    lastName: initialDraft?.lastName ?? '',
    email: initialDraft?.email ?? '',
    dateOfBirth: initialDraft?.dateOfBirth ?? '',
    guardianName: initialDraft?.guardianName ?? '',
    guardianEmail: initialDraft?.guardianEmail ?? '',
    country:
      initialDraft?.country ??
      (defaultLocale.toLowerCase().startsWith('de') ? 'DE' : ''),
    phone: initialDraft?.phone ?? '',
    bloodGroup: String(initialDraft?.bloodGroup ?? ''),
    licenseNumber: initialDraft?.licenseNumber ?? '',
    street: initialDraft?.street ?? '',
    postalCode: initialDraft?.postalCode ?? '',
    city: initialDraft?.city ?? '',
    emergencyContactName: initialDraft?.emergencyContactName ?? '',
    emergencyContactPhone: initialDraft?.emergencyContactPhone ?? '',
    publicationPreference: initialDraft?.publicationPreference ?? '',
  });
  const [vehicles, setVehicles] = useState<VehicleEntry[]>(
    initialDraft?.vehicles.length ? initialDraft.vehicles : [emptyVehicle()],
  );
  const [accepted, setAccepted] = useState<Record<string, boolean>>(
    initialDraft?.accepted ?? {},
  );
  const [customAnswers, setCustomAnswers] = useState<
    Record<string, string | boolean | { objectId: string; uploadToken: string }>
  >(initialDraft?.customAnswers ?? {});
  const [uploadedNames, setUploadedNames] = useState<Record<string, string>>(
    {},
  );
  const [submissionId] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [numberAvailability, setNumberAvailability] = useState<
    Record<number, boolean | null | 'error'>
  >({});
  const numberLookup = useRef<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submissionResult, setSubmissionResult] =
    useState<RegistrationSubmissionResult | null>(null);
  const [paymentChoice, setPaymentChoice] = useState<
    'online' | 'bank_transfer' | 'later'
  >('later');
  const [paymentInstructions, setPaymentInstructions] = useState<{
    accountName: string;
    iban: string;
    bic: string | null;
    paymentReference: string;
    amountCents: number;
    currency: string;
  } | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let alive = true;
    (preview ? adminFetch : fetch)(
      preview
        ? `/admin/events/by-slug/${encodeURIComponent(eventSlug)}/registration-preview`
        : `/public/organizations/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventSlug)}/registration/form`,
      { cache: 'no-store' },
    )
      .then(async (response) => {
        if (!response.ok) {
          if (alive)
            setFormMissing(response.status === 404 || response.status === 410);
          throw new Error();
        }
        return response.json();
      })
      .then((body: unknown) => {
        if (!alive || !body || typeof body !== 'object') return;
        const value = body as FormPayload;
        const languages = EventLanguagesSchema.parse(
          value.event.languages ?? [...defaultEventLanguages],
        );
        const available = registrationLanguages(languages);
        // Never relabel a resumed draft, even if the event changed since resume.
        if (
          !available.length ||
          (preserveDraftLanguage &&
            !available.some((language) => language === defaultLocale))
        ) {
          setFormMissing(true);
          throw new Error('Registration language unavailable');
        }
        const form = StandardRegistrationFormSchema.parse(value.form);
        const registrationFormConfig = RegistrationFormConfigSchema.parse(
          value.registrationFormConfig ?? defaultRegistrationFormConfig,
        );
        if (alive) {
          setLocale((current) =>
            available.includes(current) ? current : available[0]!,
          );
          setPayload({
            ...value,
            event: { ...value.event, languages },
            form,
            registrationFormConfig,
          });
        }
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, [
    organizationId,
    eventSlug,
    loadRevision,
    preview,
    initialDraft,
    defaultLocale,
    preserveDraftLanguage,
  ]);

  return {
    preview,
    locale,
    setLocale,
    t,
    payload,
    loadError,
    formMissing,
    retryLoad,
    step,
    setStep,
    values,
    setValues,
    vehicles,
    setVehicles,
    accepted,
    setAccepted,
    customAnswers,
    setCustomAnswers,
    uploadedNames,
    setUploadedNames,
    submissionId,
    submitting,
    setSubmitting,
    error,
    setError,
    numberAvailability,
    setNumberAvailability,
    numberLookup,
    submitted,
    submissionResult,
    setSubmissionResult,
    setSubmitted,
    paymentChoice,
    setPaymentChoice,
    paymentInstructions,
    setPaymentInstructions,
    savingDraft,
    setSavingDraft,
    draftMessage,
    setDraftMessage,
    formRef,
  };
}
export type RegistrationState = ReturnType<typeof useRegistrationState>;
