import { Field } from '../../shared/registration-fields/index.js';
import type { RegistrationModel } from './RegistrationModel.js';
import type { RegistrationActions } from './RegistrationActions.js';
import { RegistrationAboutFields } from './RegistrationAboutFields.js';
import {
  RegistrationContactFields,
  RegistrationPhoneField,
} from './RegistrationContactFields.js';
import {
  RegistrationDriverField,
  driverFieldValue,
  updateDriverField,
} from './RegistrationDriverField.js';
export function RegistrationDriverStep({
  model,
  actions,
}: {
  model: RegistrationModel;
  actions: RegistrationActions;
}) {
  const {
    currentStep,
    locale,
    payload,
    values,
    setValues,
    t,
    guardianRequired,
  } = model;
  const minimum = payload.registrationSettings.minimumAge;
  return (
    <>
      {[...(currentStep?.fields ?? [])]
        .sort(
          (a, b) =>
            ['firstName', 'lastName', 'dateOfBirth', 'email'].indexOf(a.key) -
            ['firstName', 'lastName', 'dateOfBirth', 'email'].indexOf(b.key),
        )
        .map((field) => (
          <RegistrationDriverField
            key={field.key}
            field={field}
            locale={locale}
            value={driverFieldValue(values, field.key)}
            {...(field.key === 'dateOfBirth' &&
            minimum !== null &&
            values.dateOfBirth &&
            model.age < minimum
              ? {
                  error:
                    locale === 'de'
                      ? 'Das Mindestalter beträgt ' +
                        minimum +
                        ' Jahre. Bitte prüfe das Datum oder kontaktiere das Nennbüro.'
                      : 'The minimum age is ' +
                        minimum +
                        ' years. Please check the date or contact the organizer.',
                }
              : {})}
            onChange={(value) =>
              setValues((old) => updateDriverField(old, field.key, value))
            }
          />
        ))}
      <RegistrationPhoneField
        config={payload.registrationFormConfig}
        values={values}
        onChange={(patch) => setValues((old) => ({ ...old, ...patch }))}
        t={t}
      />
      <RegistrationContactFields
        section="driver"
        config={payload.registrationFormConfig}
        values={values}
        onChange={(patch) => setValues((old) => ({ ...old, ...patch }))}
        t={t}
      />
      <RegistrationAboutFields model={model} actions={actions} />
      {guardianRequired && (
        <div className="guardian-fields">
          <p>
            {locale === 'de'
              ? 'Bei Minderjährigen benötigen wir die Angaben einer sorgeberechtigten Person.'
              : 'For minors, we need the details of a parent or guardian.'}
          </p>
          <Field
            label={t.guardianName}
            required
            autoComplete="section-guardian name"
            value={values.guardianName}
            onChange={(event) =>
              setValues((old) => ({ ...old, guardianName: event.target.value }))
            }
          />
          <Field
            label={t.guardianEmail}
            type="email"
            required
            autoComplete="section-guardian email"
            value={values.guardianEmail}
            onChange={(event) =>
              setValues((old) => ({
                ...old,
                guardianEmail: event.target.value,
              }))
            }
          />
        </div>
      )}
    </>
  );
}
