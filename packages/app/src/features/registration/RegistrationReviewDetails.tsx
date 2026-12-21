import type { RegistrationModel } from './RegistrationModel.js';
import { entryExtras } from './RegistrationDomain.js';
export function RegistrationReviewDetails({
  model,
}: {
  model: RegistrationModel;
}) {
  const { payload, values, t, locale, customAnswers, uploadedNames, vehicles } =
    model;
  const config = payload.registrationFormConfig;
  const de = locale === 'de';
  const asked = (key: keyof typeof config.fields) =>
    config.fields[key].state !== 'hidden';
  const country = values.country
    ? new Intl.DisplayNames([locale], { type: 'region' }).of(values.country)
    : '';
  const publication =
    values.publicationPreference === 'name_visible'
      ? t.publicationNameVisible
      : values.publicationPreference === 'initials'
        ? t.publicationInitials
        : values.publicationPreference === 'hidden'
          ? t.publicationHidden
          : '';
  const rows: [string, string | undefined | false][] = [
    [t.street, asked('street') && values.street],
    [t.postalCode, asked('postalCode') && values.postalCode],
    [t.city, asked('city') && values.city],
    [t.country, asked('country') && country],
    [t.licenseNumber, asked('licenseNumber') && values.licenseNumber],
    [t.bloodGroup, asked('bloodGroup') && values.bloodGroup],
    [t.publicationPreference, asked('publicationPreference') && publication],
  ];
  const healthAccepted = payload.consents.some(
    (term) =>
      term.key === 'health' &&
      term.language === locale &&
      model.accepted[term.key + ':' + term.version + ':' + term.language],
  );
  return (
    <details className="registration-review-details registration-review-wide">
      <summary>
        {de ? 'Alle weiteren Angaben prüfen' : 'Review all additional details'}
      </summary>
      <dl>
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        {config.customFields.map((field) => {
          const answer = customAnswers[field.key];
          if (answer === undefined || answer === '') return null;
          return (
            <div key={field.key}>
              <dt>{field.label[locale]}</dt>
              <dd>
                {typeof answer === 'boolean'
                  ? answer
                    ? de
                      ? 'Ja'
                      : 'Yes'
                    : de
                      ? 'Nein'
                      : 'No'
                  : typeof answer === 'object'
                    ? uploadedNames[field.key] ||
                      (de
                        ? 'Datei für Fortsetzung gespeichert'
                        : 'File retained for continuation')
                    : answer}
              </dd>
            </div>
          );
        })}
      </dl>
      {!healthAccepted &&
        (values.bloodGroup || values.emergencyContactName) && (
          <p>
            {de
              ? 'Ohne Gesundheits-Einwilligung werden Gesundheitsdaten und Notfallkontakt nicht übermittelt.'
              : 'Without health consent, health data and the emergency contact will not be submitted.'}
          </p>
        )}
      {vehicles.map((vehicle, index) => {
        const extras = entryExtras(payload, vehicle);
        const details: [string, string | undefined | false][] = [
          [t.registration, vehicle.registration],
          [t.displacement, asked('displacement') && vehicle.displacementCc],
          [t.cylinders, asked('cylinders') && vehicle.cylinders],
          [
            t.transponderNumber,
            asked('transponderNumber') && vehicle.transponderNumber,
          ],
          [
            t.vehiclePassNumber,
            asked('vehiclePassNumber') && vehicle.vehiclePassNumber,
          ],
          [t.owner, asked('owner') && vehicle.ownerName],
          [t.history, asked('history') && vehicle.history],
          [t.passengerEmail, extras.hasPassenger && vehicle.passengerEmail],
          [
            t.spareVehicle,
            extras.hasSpareVehicle &&
              [
                vehicle.spareVehicleMake,
                vehicle.spareVehicleModel,
                vehicle.spareVehicleYear,
                vehicle.spareVehicleRegistration,
              ]
                .filter(Boolean)
                .join(' · '),
          ],
        ];
        return (
          <section key={index}>
            <h3>
              {de ? 'Startmeldung ' : 'Entry '}
              {index + 1}
            </h3>
            <dl>
              {details
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
          </section>
        );
      })}
    </details>
  );
}
