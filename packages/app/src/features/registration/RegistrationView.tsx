import { RegistrationCard, RegistrationNotice, Toast } from '@nennbox/ui';
import { useEffect, useRef } from 'react';
import { LegalLinks } from '../legal/PublicLegalText.js';
import { RegistrationProgress } from './RegistrationProgress.js';
import { RegistrationFieldsProvider } from '../../shared/registration-fields/index.js';
import type { RegistrationModel } from './RegistrationModel.js';
import type { RegistrationActions } from './RegistrationActions.js';
import {
  RegistrationHeader,
  registrationBrandStyle,
  RegistrationSummary,
} from './RegistrationChrome.js';
import { RegistrationVehicleFields } from './RegistrationVehicleFields.js';
import { RegistrationReview } from './RegistrationReview.js';
import { RegistrationPayment } from './RegistrationPayment.js';
import { RegistrationFooter } from './RegistrationFooter.js';
import { RegistrationDriverStep } from './RegistrationDriverStep.js';
import {
  RegistrationStart,
  RegistrationPassengers,
  RegistrationHealth,
} from './RegistrationStepFields.js';
import { useRegistrationFormValidation } from './useRegistrationFormValidation.js';

export function RegistrationView({
  model,
  actions,
  organizationId,
  eventSlug,
  memoryImported = false,
}: {
  model: RegistrationModel;
  actions: RegistrationActions;
  organizationId: string;
  eventSlug: string;
  memoryImported?: boolean;
}) {
  const {
    payload,
    formRef,
    currentStep,
    locale,
    vehicles,
    setVehicle,
    setVehicles,
    t,
    numberLookup,
    numberAvailability,
    setNumberAvailability,
    error,
    setStep,
    steps,
    draftMessage,
    paymentStepEnabled,
  } = model;
  const id = currentStep?.id;
  const { missingCount, validate } = useRegistrationFormValidation(
    formRef,
    id,
    locale,
  );
  const previousStep = useRef(id);
  useEffect(() => {
    if (previousStep.current !== id) {
      document.getElementById('registration-step-title')?.focus();
      previousStep.current = id;
    }
  }, [id]);
  const editStep = (key: string) =>
    setStep(steps.findIndex((item) => item.id === key));
  const review = (section: 'consent' | 'review') => (
    <RegistrationReview
      model={model}
      section={section}
      onEditDriver={() => editStep('driver')}
      onEditEntries={() => editStep('vehicles')}
    />
  );
  return (
    <RegistrationFieldsProvider locale={locale}>
      <section
        className="registration nb-public-form"
        aria-labelledby="registration-title"
        style={registrationBrandStyle(model)}
      >
        <RegistrationHeader
          model={model}
          organizationId={organizationId}
          eventSlug={eventSlug}
        />
        <main className="registration-container">
          {model.preview && (
            <RegistrationNotice variant="field" tone="warning">
              {locale === 'de'
                ? 'Vorschau – nichts wird gespeichert oder versendet'
                : 'Preview – nothing is saved or sent'}
            </RegistrationNotice>
          )}
          {memoryImported && (
            <RegistrationNotice variant="field" tone="success">
              {locale === 'de'
                ? 'Übernommen – bitte prüfen. Nur ausgewählte Angaben wurden eingesetzt. Deine E-Mail-Adresse, Klasse und Einwilligungen gibst du selbst an. Noch nichts abgesendet.'
                : 'Reused — please review. Only selected details were filled in. Enter your email address, class and consents yourself. Nothing submitted yet.'}
            </RegistrationNotice>
          )}
          <RegistrationProgress model={model} />
          <div className="registration-layout">
            <RegistrationCard
              variant="step"
              titleId="registration-step-title"
              title={
                t.stepTitles[id as keyof typeof t.stepTitles] ??
                currentStep?.title[locale]
              }
              description={t.stepIntros[id as keyof typeof t.stepIntros]}
              beforeTitle={error && <p role="alert">{error}</p>}
              id="registration-form"
              ref={formRef}
              noValidate
              onInput={() => {
                if (error) model.setError('');
                if (
                  draftMessage.startsWith('Der Entwurf konnte') ||
                  draftMessage.startsWith('The draft could not')
                )
                  model.setDraftMessage('');
              }}
              onSubmit={(event) => {
                event.preventDefault();
                if (model.preview || validate()) void actions.submit(event);
              }}
            >
              <fieldset key={id}>
                <legend>
                  {id === 'start'
                    ? locale === 'de'
                      ? 'Deine Nennung'
                      : 'Your entry'
                    : currentStep?.title[locale]}
                </legend>
                {id === 'start' && <RegistrationStart model={model} />}
                {id === 'driver' && (
                  <RegistrationDriverStep model={model} actions={actions} />
                )}
                {id === 'vehicles' && (
                  <>
                    {payload.registrationFormConfig.features
                      .multipleEntries && (
                      <p className="registration-step-description">
                        {locale === 'de'
                          ? 'Für jedes Fahrzeug und jede Klasse kannst du eine Startmeldung anlegen.'
                          : 'You can create an entry for each vehicle and class.'}
                      </p>
                    )}
                    <RegistrationVehicleFields
                      field={{
                        key: 'entries',
                        label: {
                          de: 'Fahrzeug und Klasse',
                          en: 'Vehicle and class',
                        },
                      }}
                      locale={locale}
                      vehicles={vehicles}
                      setVehicle={setVehicle}
                      setVehicles={setVehicles}
                      payload={payload}
                      t={t}
                      numberLookupRef={numberLookup}
                      numberAvailability={numberAvailability}
                      setNumberAvailability={setNumberAvailability}
                      organizationId={organizationId}
                      eventSlug={eventSlug}
                      preview={model.preview}
                      validateCurrent={validate}
                    />
                  </>
                )}
                {id === 'passenger' && <RegistrationPassengers model={model} />}
                {id === 'health' && <RegistrationHealth model={model} />}
                {id === 'consent' && review('consent')}
                {id === 'review' && (
                  <>
                    {review('review')}
                    {paymentStepEnabled && !model.preview && (
                      <RegistrationPayment model={model} />
                    )}
                  </>
                )}
              </fieldset>
              {draftMessage && <p role="status">{draftMessage}</p>}
              <RegistrationFooter model={model} actions={actions} />
            </RegistrationCard>
            <RegistrationSummary model={model} />
          </div>
        </main>
        <Toast variant="feedback" duration={0} dismissLabel="">
          {missingCount > 0 &&
            (missingCount === 1
              ? t.oneMissing
              : t.manyMissing.replace('{count}', String(missingCount)))}
        </Toast>
        <footer className="registration-site-footer">
          <span>{payload.organization.name} · Nennung mit NENNBOX</span>
          <LegalLinks locale={locale} />
        </footer>
      </section>
    </RegistrationFieldsProvider>
  );
}
