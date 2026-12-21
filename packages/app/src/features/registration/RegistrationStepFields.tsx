import { SelectField } from '../../shared/registration-fields/index.js';
import type { RegistrationModel } from './RegistrationModel.js';
import { vehicleExtras } from './RegistrationDomain.js';
import { RegistrationVehicleExtras } from './RegistrationVehicleExtras.js';
import { RegistrationContactFields } from './RegistrationContactFields.js';
import { registrationDistinctErrors } from './distinctParticipantErrors.js';

export function RegistrationStart({ model }: { model: RegistrationModel }) {
  const { locale, vehicles, payload, setVehicle, t } = model;
  return (
    <>
      <p className="registration-start-intro">
        {payload.event.name} ·{' '}
        {new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }).format(new Date(payload.event.startsOn + 'T00:00:00Z'))}
      </p>
      <div className="registration-open-notice">
        <strong>
          {locale === 'de' ? 'Nennung offen' : 'Registration open'}
        </strong>
        <span>
          {model.startingFeeMessage}
          {model.registrationCloseDate
            ? ' · ' +
              (locale === 'de' ? 'Bis ' : 'Until ') +
              model.registrationCloseDate
            : ''}
        </span>
      </div>
      <p>
        {locale === 'de'
          ? 'Für welche Klasse möchtest du nennen?'
          : 'Which class would you like to enter?'}
      </p>
      {vehicles.map((vehicle, index) => (
        <SelectField
          key={index}
          label={vehicles.length > 1 ? t.class + ' ' + (index + 1) : t.class}
          required
          value={vehicle.classId}
          onChange={(event) =>
            setVehicle(index, { classId: event.target.value })
          }
        >
          <option value="">
            {locale === 'de' ? 'Bitte auswählen' : 'Select an option'}
          </option>
          {payload.classes.map((option) => (
            <option
              key={option.id}
              value={option.id}
              disabled={
                new Set(vehicles.map((entry) => entry.classId).filter(Boolean))
                  .size >=
                  payload.registrationSettings.maximumClassesPerGroup &&
                !vehicles.some(
                  (entry, i) => i !== index && entry.classId === option.id,
                ) &&
                vehicle.classId !== option.id
              }
            >
              {option.name} ({option.code})
            </option>
          ))}
        </SelectField>
      ))}
      <details className="registration-extra">
        <summary>
          {locale === 'de'
            ? 'Teilnahme & Veranstaltungsinformationen'
            : 'Participation & event information'}
        </summary>
        <p>
          {locale === 'de'
            ? 'Die gewählte Klasse bestimmt Startgeld und verfügbare Zusatzoptionen.'
            : 'Your class determines the entry fee and available options.'}
        </p>
      </details>
    </>
  );
}

export function RegistrationPassengers({
  model,
}: {
  model: RegistrationModel;
}) {
  const { passengerErrors } = registrationDistinctErrors(
    model.values,
    model.vehicles,
    model.payload,
    model.locale,
  );
  return (
    <>
      {model.vehicles.map((vehicle, index) => {
        const { passengerMode } = vehicleExtras(model.payload, vehicle.classId);
        if (passengerMode === 'none') return null;
        return (
          <section key={index}>
            <h2>
              {
                model.payload.classes.find(
                  (item) => item.id === vehicle.classId,
                )?.name
              }
            </h2>
            <RegistrationVehicleExtras
              vehicle={vehicle}
              passengerMode={passengerMode}
              spareVehicle={false}
              onChange={(patch) => model.setVehicle(index, patch)}
              t={model.t}
              {...(passengerErrors[index]
                ? { passengerError: passengerErrors[index] }
                : {})}
            />
          </section>
        );
      })}
    </>
  );
}

export function RegistrationHealth({ model }: { model: RegistrationModel }) {
  const { contactErrors } = registrationDistinctErrors(
    model.values,
    model.vehicles,
    model.payload,
    model.locale,
  );
  return (
    <>
      <p className="registration-field-hint">
        {model.locale === 'de'
          ? 'Wenn du einen Notfallkontakt angibst, benötigen wir Name und Telefon. Gesundheitsdaten und Notfallkontakt werden nur mit deiner Gesundheits-Einwilligung übermittelt.'
          : 'If you provide an emergency contact, enter both name and phone. Health data and emergency contacts are only submitted with your health consent.'}
      </p>
      <RegistrationContactFields
        section="health"
        config={model.payload.registrationFormConfig}
        values={model.values}
        onChange={(patch) => model.setValues((old) => ({ ...old, ...patch }))}
        t={model.t}
        errors={contactErrors}
      />
    </>
  );
}
