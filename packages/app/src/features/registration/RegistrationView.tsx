import { focusRegistrationError } from './registrationFormErrors.js';
import { LegalLinks } from '../legal/PublicLegalText.js';
import { Steps } from '@nennbox/ui';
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
}: {
  model: RegistrationModel;
  actions: RegistrationActions;
  organizationId: string;
  eventSlug: string;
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
    step,
    setStep,
    steps,
    draftMessage,
    paymentStepEnabled,
  } = model;
  const id = currentStep?.id;
  const de = locale === 'de';
  const { errors, validate } = useRegistrationFormValidation(
    formRef,
    id,
    locale,
  );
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
        className="registration"
        aria-labelledby="registration-title"
        style={registrationBrandStyle(model)}
      >
        <RegistrationHeader
          model={model}
          organizationId={organizationId}
          eventSlug={eventSlug}
        />
        <main className="registration-container">
          <Steps
            steps={steps.map((item) => item.title[locale])}
            current={step}
            label={de ? 'Anmeldeschritte' : 'Registration steps'}
            completedLabel={de ? 'Abgeschlossen' : 'Completed'}
            variant="registration"
            compactLabel={
              (de ? 'Schritt ' : 'Step ') +
              (step + 1) +
              (de ? ' von ' : ' of ') +
              steps.length +
              ' · ' +
              (currentStep?.title[locale] ?? '')
            }
          />
          <progress
            className="registration-mobile-progress"
            max={steps.length}
            value={step + 1}
            aria-label={de ? 'Fortschritt' : 'Progress'}
          />
          <div className="registration-layout">
            <form
              className="registration-form"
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
                if (validate()) void actions.submit(event);
              }}
            >
              {errors.length > 0 && (
                <div
                  id="registration-errors"
                  className="registration-error-summary"
                  role="alert"
                  tabIndex={-1}
                >
                  <h2>
                    {de
                      ? 'Bitte prüfe deine Angaben'
                      : 'Please check your details'}
                  </h2>
                  {id === 'consent' && <p>{t.requiredConsent}</p>}
                  <ul>
                    {errors.map((item) => (
                      <li key={item.id}>
                        <a
                          href={'#' + item.id}
                          onClick={(event) => {
                            event.preventDefault();
                            focusRegistrationError(item.id);
                          }}
                        >
                          {item.label}: {item.message}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              <fieldset key={id}>
                <legend>
                  {id === 'start'
                    ? de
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
                        {de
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
                    {paymentStepEnabled && (
                      <RegistrationPayment model={model} />
                    )}
                  </>
                )}
              </fieldset>
              {draftMessage && <p role="status">{draftMessage}</p>}
              <RegistrationFooter model={model} actions={actions} />
            </form>
            <RegistrationSummary model={model} />
          </div>
        </main>
        <footer className="registration-site-footer">
          <span>{payload.organization.name} · Nennung mit NENNBOX</span>
          <LegalLinks locale={locale} />
        </footer>
      </section>
    </RegistrationFieldsProvider>
  );
}
