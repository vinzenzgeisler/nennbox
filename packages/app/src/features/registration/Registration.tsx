import { RegistrationPreviewContext } from './RegistrationPreviewContext.js';
import type { ReactNode } from 'react';
import { RegistrationUnavailable } from './RegistrationUnavailable.js';
import { RegistrationConfirmation } from './RegistrationConfirmation.js';
import type { RegistrationDraft } from '@nennbox/contracts';
import { PaymentReturn } from './PaymentReturn.js';
import { useRegistrationState } from './useRegistrationState.js';
import { deriveRegistration } from './RegistrationModel.js';
import { createRegistrationActions } from './RegistrationActions.js';
import { RegistrationView } from './RegistrationView.js';
import { withoutUnconsentedHealthFields } from './RegistrationPayloadFields.js';
import {
  RegistrationHeader,
  RegistrationSummary,
  registrationBrandStyle,
} from './RegistrationChrome.js';
export { estimateRegistrationTotal } from './RegistrationDomain.js';

export function Registration({
  organizationId,
  eventSlug,
  defaultLocale,
  initialDraft,
  memoryImported = false,
  preview = false,
}: {
  organizationId: string;
  eventSlug: string;
  defaultLocale: string;
  initialDraft?: RegistrationDraft;
  memoryImported?: boolean;
  preview?: boolean;
}) {
  const state = useRegistrationState({
    organizationId,
    eventSlug,
    defaultLocale,
    preview,
    preserveDraftLanguage: Boolean(initialDraft && !memoryImported),
    ...(initialDraft ? { initialDraft } : {}),
  });
  const { loadError, t, submitted, locale } = state;
  const payload = state.payload
    ? withoutUnconsentedHealthFields(state.payload, locale)
    : state.payload;
  if (!payload)
    return (
      <RegistrationUnavailable
        locale={locale}
        loading={!loadError}
        missing={state.formMissing}
        onRetry={state.retryLoad}
      />
    );
  const model = { ...state, ...deriveRegistration(state, payload), payload };
  const paymentReturn = new URLSearchParams(window.location.search).get(
    'payment',
  );
  // Confirmation and payment return share the form's header and layout.
  const framed = (content: ReactNode) => (
    <section
      className="registration nb-public-form"
      style={registrationBrandStyle(model)}
    >
      <RegistrationHeader
        model={model}
        organizationId={organizationId}
        eventSlug={eventSlug}
      />
      <main className="registration-container">{content}</main>
    </section>
  );
  if (
    !preview &&
    (paymentReturn === 'return' ||
      paymentReturn === 'success' ||
      paymentReturn === 'cancelled')
  )
    return framed(
      <PaymentReturn
        organizationId={organizationId}
        eventSlug={eventSlug}
        locale={locale}
      />,
    );
  if (submitted)
    return framed(
      <div className="registration-layout">
        <RegistrationConfirmation
          model={model}
          organizationId={organizationId}
          eventSlug={eventSlug}
        />
        <RegistrationSummary model={model} />
      </div>,
    );

  const actions = createRegistrationActions(model, organizationId, eventSlug);

  if (!preview && !payload.consents.some((item) => item.language === locale))
    return (
      <section>
        <h2>{payload.event.name}</h2>
        <p role="alert">{t.consentUnavailable}</p>
      </section>
    );

  return (
    <RegistrationPreviewContext.Provider value={preview}>
      <RegistrationView
        model={model}
        actions={actions}
        organizationId={organizationId}
        eventSlug={eventSlug}
        memoryImported={memoryImported}
      />
    </RegistrationPreviewContext.Provider>
  );
}
