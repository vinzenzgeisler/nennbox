import { RegistrationDetail, Stack } from '@nennbox/ui';
import { EmbeddedCheckout } from '../payment/EmbeddedCheckout.js';
import { startInvoiceCheckout } from '../payment/startInvoiceCheckout.js';
import type { RegistrationModel } from './RegistrationModel.js';

export function RegistrationConfirmation({
  model,
  organizationId,
  eventSlug,
}: {
  model: RegistrationModel;
  organizationId: string;
  eventSlug: string;
}) {
  const { t, locale, paymentInstructions } = model;
  return (
    <section
      className="registration-confirmation"
      aria-labelledby="registration-success"
    >
      <h2 id="registration-success">
        {t.thanks.replace('{name}', model.values.firstName)}
      </h2>
      <p role="status">{t.submitted}</p>
      <span className="registration-success-mark" aria-hidden="true">
        ✓
      </span>
      <h3>{t.confirmationLink}</h3>
      <p className="registration-confirmation-email">{model.values.email}</p>
      <p>{t.admissionPending}</p>
      {model.submissionResult?.entries && (
        <ul aria-label={locale === 'de' ? 'Startmeldungen' : 'Entries'}>
          {model.submissionResult.entries.map((entry, index) => (
            <li key={entry.entryId}>
              {index + 1}:{' '}
              {entry.status === 'waitlisted'
                ? locale === 'de'
                  ? `Auf der Warteliste, Platz ${entry.waitlistPosition}`
                  : `On the waiting list, position ${entry.waitlistPosition}`
                : locale === 'de'
                  ? 'Nennung eingegangen'
                  : 'Registration received'}
            </li>
          ))}
        </ul>
      )}
      {model.paymentChoice === 'online' &&
        model.submissionResult?.invoiceId && (
          <Stack gap={4} aria-labelledby="registration-pay-online">
            <h3 id="registration-pay-online">
              {locale === 'de' ? 'Jetzt bezahlen' : 'Pay now'}
            </h3>
            <EmbeddedCheckout
              configUrl={`/public/organizations/${encodeURIComponent(organizationId)}/payment-config`}
              locale={locale}
              summary={
                <>
                  <RegistrationDetail
                    label={locale === 'de' ? 'Fahrer' : 'Driver'}
                  >
                    <p>
                      {model.values.firstName} {model.values.lastName}
                    </p>
                  </RegistrationDetail>
                  {model.vehicles.map((vehicle, index) => (
                    <RegistrationDetail
                      key={index}
                      label={
                        locale === 'de'
                          ? 'Fahrzeug / Klasse'
                          : 'Vehicle / class'
                      }
                    >
                      <p>
                        {vehicle.make} {vehicle.model} ·{' '}
                        {
                          model.payload.classes.find(
                            (item) => item.id === vehicle.classId,
                          )?.name
                        }
                        {vehicle.requestedStartNumber
                          ? ` · ${locale === 'de' ? 'Startnummerwunsch' : 'Requested number'} #${vehicle.requestedStartNumber}`
                          : ''}
                      </p>
                    </RegistrationDetail>
                  ))}
                </>
              }
              startCheckout={() =>
                startInvoiceCheckout(
                  organizationId,
                  model.submissionResult!.invoiceId!,
                )
              }
            />
          </Stack>
        )}
      {paymentInstructions && (
        <section
          className="registration-payment-instructions"
          aria-label={
            locale === 'de' ? 'Überweisungsdaten' : 'Bank transfer details'
          }
        >
          <h3>{locale === 'de' ? 'Überweisung' : 'Bank transfer'}</h3>
          <dl>
            <dt>{locale === 'de' ? 'Empfänger' : 'Recipient'}</dt>
            <dd>{paymentInstructions.accountName}</dd>
            <dt>IBAN</dt>
            <dd>{paymentInstructions.iban}</dd>
            {paymentInstructions.bic && (
              <>
                <dt>BIC</dt>
                <dd>{paymentInstructions.bic}</dd>
              </>
            )}
            <dt>{locale === 'de' ? 'Betrag' : 'Amount'}</dt>
            <dd>
              {new Intl.NumberFormat(locale, {
                style: 'currency',
                currency: paymentInstructions.currency,
              }).format(paymentInstructions.amountCents / 100)}
            </dd>
            <dt>
              {locale === 'de' ? 'Verwendungszweck' : 'Payment reference'}
            </dt>
            <dd>{paymentInstructions.paymentReference}</dd>
          </dl>
        </section>
      )}
      <p>
        {locale === 'de'
          ? 'Nach Bestätigung deiner E-Mail kannst du deine Nennung jederzeit einsehen.'
          : 'After verifying your email, you can view your entry at any time.'}
      </p>
      <a
        className="registration-success-link"
        href={`/events/${encodeURIComponent(eventSlug)}/my-entry`}
      >
        {locale === 'de' ? 'Meine Nennung' : 'My entry'}
      </a>
    </section>
  );
}
