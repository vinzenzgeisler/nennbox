import { registrationLocaleStep } from './registrationSteps.js';
import type { CSSProperties } from 'react';
import './styles.css';
import { Button, RegistrationCard } from '@nennbox/ui';
import type { RegistrationModel } from './RegistrationModel.js';

function formatEventStartDate(startsOn: string, locale: 'de' | 'en') {
  // Event dates are calendar dates, not instants; UTC prevents time-zone shifts.
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${startsOn}T00:00:00.000Z`));
}

export function registrationBrandStyle({
  contrastColors,
  payload,
  step = 0,
  steps = [],
}: Pick<RegistrationModel, 'contrastColors' | 'payload'> &
  Partial<Pick<RegistrationModel, 'step' | 'steps'>>): CSSProperties &
  Record<`--brand-${string}`, string> {
  return {
    '--brand-primary': contrastColors.primarySurface,
    '--brand-accent': contrastColors.accentSurface,
    '--brand-primary-text': contrastColors.primaryForeground,
    '--brand-accent-text': contrastColors.accentForeground,
    '--brand-link': contrastColors.linkColor,
    '--brand-progress': `${((step + 1) / Math.max(steps.length, 1)) * 100}%`,
    '--brand-radius':
      payload.registrationFormConfig.branding.corners === 'rounded'
        ? '6px'
        : '0',
  };
}

export function RegistrationHeader({
  model,
  organizationId,
  eventSlug,
}: {
  model: RegistrationModel;
  organizationId: string;
  eventSlug: string;
}) {
  const { locale, setLocale, payload } = model;
  const branding = payload.registrationFormConfig.branding;
  const logo =
    model.contrastColors.primaryForeground === '#FFFFFF'
      ? (branding.logoDarkObjectId ?? branding.logoLightObjectId)
      : branding.logoLightObjectId;
  const changeLocale = (next: 'de' | 'en') => {
    if (next === locale) return;
    model.setStep(
      model.currentStep
        ? registrationLocaleStep(
            model.registrationSourcePayload,
            model.vehicles,
            next,
            model.currentStep.id,
          )
        : 0,
    );
    setLocale(next);
  };
  return (
    <>
      <header className="registration-header">
        <div className="registration-header-inner">
          <div className="registration-brand">
            {logo ? (
              <img
                className="registration-logo"
                src={
                  (model.preview
                    ? '/admin/events/by-slug/' +
                      encodeURIComponent(eventSlug) +
                      '/registration-preview/assets/'
                    : '/public/organizations/' +
                      encodeURIComponent(organizationId) +
                      '/events/' +
                      encodeURIComponent(eventSlug) +
                      '/registration-assets/') + encodeURIComponent(logo)
                }
                alt=""
              />
            ) : eventSlug === 'historischer-bergpreis-2027' ? (
              <img
                className="registration-logo"
                src="/registration-demo-logo.svg"
                alt=""
              />
            ) : null}
            <p className="registration-organization-name">
              {payload.organization.name}
            </p>
          </div>
          <div
            className="registration-language"
            role="group"
            aria-label={locale === 'de' ? 'Sprache' : 'Language'}
          >
            <Button
              type="button"
              variant={locale === 'de' ? 'primary-dark' : 'secondary'}
              aria-label="Deutsch"
              aria-pressed={locale === 'de'}
              onClick={() => changeLocale('de')}
            >
              DE
            </Button>
            <Button
              type="button"
              variant={locale === 'en' ? 'primary-dark' : 'secondary'}
              aria-label="English"
              aria-pressed={locale === 'en'}
              onClick={() => changeLocale('en')}
            >
              EN
            </Button>
          </div>
        </div>
      </header>
      <div className="registration-event">
        {payload.registrationFormConfig.branding.headerImageObjectId && (
          <img
            className="registration-header-image"
            src={`${model.preview ? `/admin/events/by-slug/${encodeURIComponent(eventSlug)}/registration-preview/assets` : `/public/organizations/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventSlug)}/registration-assets`}/${encodeURIComponent(payload.registrationFormConfig.branding.headerImageObjectId)}`}
            alt=""
          />
        )}
        <div>
          <p className="registration-event-date">
            {formatEventStartDate(payload.event.startsOn, locale)}
          </p>
          <h1 id="registration-title">{payload.event.name}</h1>
        </div>
        {!model.submitted && !model.preview && (
          <p className="registration-open-notice">
            <span aria-hidden="true">●</span> {model.t.registrationOpen}
            {model.registrationCloseDate && (
              <span>
                {' '}
                · {model.t.until} {model.registrationCloseDate}
              </span>
            )}
          </p>
        )}
        {model.step === 0 && payload.registrationFormConfig.welcomeText && (
          <p className="registration-welcome">
            {payload.registrationFormConfig.welcomeText}
          </p>
        )}
      </div>
    </>
  );
}

export function RegistrationSummary({ model }: { model: RegistrationModel }) {
  const { locale, vehicles, estimateMessage, registrationCloseDate, payload } =
    model;
  const deadline =
    registrationCloseDate ?? (locale === 'de' ? 'Nicht festgelegt' : 'Not set');
  const feeSummary = vehicles.some((vehicle) => !vehicle.classId)
    ? model.startingFeeMessage
    : estimateMessage;
  return (
    <RegistrationCard
      variant="summary"
      title={locale === 'de' ? 'Deine Nennung' : 'Your entry'}
      aria-label={locale === 'de' ? 'Deine Nennung' : 'Your entry'}
    >
      <dl>
        <div className="registration-summary-row">
          <dt>{locale === 'de' ? 'Fahrer' : 'Driver'}</dt>
          <dd>
            {[model.values.firstName, model.values.lastName]
              .filter(Boolean)
              .join(' ') || '—'}
          </dd>
        </div>
        <div className="registration-summary-row">
          <dt>{locale === 'de' ? 'Klasse' : 'Class'}</dt>
          <dd>
            {vehicles
              .map(
                (vehicle) =>
                  payload.classes.find((item) => item.id === vehicle.classId)
                    ?.code,
              )
              .filter(Boolean)
              .join(', ') || '—'}
          </dd>
        </div>
        <div className="registration-summary-row">
          <dt>{locale === 'de' ? 'Startmeldungen' : 'Entries'}</dt>
          <dd>{vehicles.length}</dd>
        </div>
        <div className="registration-summary-row">
          <dt>{locale === 'de' ? 'Startgeld' : 'Entry fee'}</dt>
          <dd>{feeSummary}</dd>
        </div>
        <div className="registration-summary-row">
          <dt>{locale === 'de' ? 'Nennungsschluss' : 'Deadline'}</dt>
          <dd>{deadline}</dd>
        </div>
      </dl>
      <details className="registration-event-details">
        <summary>
          {locale === 'de' ? 'Veranstaltung & Kontakt' : 'Event & contact'}
        </summary>
        <dl>
          <div>
            <dt>{locale === 'de' ? 'Veranstalter' : 'Organizer'}</dt>
            <dd>{payload.event.organizerName || payload.organization.name}</dd>
          </div>
          {payload.event.organizerAddress && (
            <div>
              <dt>{locale === 'de' ? 'Adresse' : 'Address'}</dt>
              <dd>{payload.event.organizerAddress}</dd>
            </div>
          )}
          {payload.organization.contactEmail && (
            <div>
              <dt>{locale === 'de' ? 'Kontakt' : 'Contact'}</dt>
              <dd>
                <a href={`mailto:${payload.organization.contactEmail}`}>
                  {payload.organization.contactEmail}
                </a>
              </dd>
            </div>
          )}
          {payload.event.arrivalNotes && (
            <div>
              <dt>{locale === 'de' ? 'Anreise' : 'Arrival'}</dt>
              <dd>{payload.event.arrivalNotes}</dd>
            </div>
          )}
          {payload.event.paddockNotes && (
            <div>
              <dt>{locale === 'de' ? 'Fahrerlager' : 'Paddock'}</dt>
              <dd>{payload.event.paddockNotes}</dd>
            </div>
          )}
        </dl>
      </details>
    </RegistrationCard>
  );
}
