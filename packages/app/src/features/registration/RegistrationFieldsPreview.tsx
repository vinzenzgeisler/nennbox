import { useState } from 'react';
import {
  AppPreviewCard,
  AppSection,
  FormSection,
  Disclosure,
} from '@nennbox/ui';
import { Field } from '../../shared/registration-fields/index.js';
import { RegistrationTextarea } from './RegistrationTextarea.js';
import { RegistrationCustomFieldsPreview } from './RegistrationCustomFieldsPreview.js';
import type { RegistrationFormConfig } from '@nennbox/contracts';
import {
  emptyVehicle,
  fieldState,
  translations,
  type DriverContact,
} from './RegistrationDomain.js';
import {
  RegistrationContactFields,
  RegistrationPhoneField,
  RegistrationPublicationField,
} from './RegistrationContactFields.js';
import { RegistrationVehicleDetailFields } from './RegistrationVehicleDetailFields.js';

/** Uses the public field components and the unsaved configuration for an immediate preview. */
export function RegistrationFieldsPreview({
  config,
}: {
  config: RegistrationFormConfig;
}) {
  const [contact, setContact] = useState<DriverContact>({
    phone: '',
    bloodGroup: '',
    licenseNumber: '',
    country: '',
    street: '',
    postalCode: '',
    city: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    publicationPreference: '',
  });
  const [birthDate, setBirthDate] = useState('');
  const [vehicle, setVehicle] = useState(emptyVehicle);
  const [requestedNumber, setRequestedNumber] = useState('');
  const [driver, setDriver] = useState({
    firstName: '',
    lastName: '',
    email: '',
    biography: '',
    organizerNotes: '',
  });
  const t = translations.de;
  return (
    <AppPreviewCard>
      <AppSection
        title="Live-Vorschau · Nennformular"
        description="So sehen Teilnehmende die Felder. Eingaben werden nicht gespeichert."
      >
        <div className="registration nb-app-stack">
          <FormSection title="Fahrer" variant="registration">
            {(['firstName', 'lastName', 'email'] as const).map((key) => (
              <Field
                key={key}
                label={
                  key === 'firstName'
                    ? 'Vorname'
                    : key === 'lastName'
                      ? 'Nachname'
                      : 'E-Mail'
                }
                type={key === 'email' ? 'email' : 'text'}
                required
                value={driver[key]}
                onChange={(event) =>
                  setDriver((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
            ))}
            {fieldState(config, 'dateOfBirth') !== 'hidden' && (
              <Field
                label="Geburtsdatum"
                type="date"
                value={birthDate}
                required={fieldState(config, 'dateOfBirth') === 'required'}
                onChange={(event) => setBirthDate(event.target.value)}
              />
            )}
            <RegistrationPhoneField
              config={config}
              values={contact}
              onChange={(patch) =>
                setContact((current) => ({ ...current, ...patch }))
              }
              t={t}
            />
            <RegistrationContactFields
              config={config}
              values={contact}
              onChange={(patch) =>
                setContact((current) => ({ ...current, ...patch }))
              }
              t={t}
            />
            <RegistrationPublicationField
              config={config}
              values={contact}
              onChange={(patch) =>
                setContact((current) => ({ ...current, ...patch }))
              }
              t={t}
            />
            {(['biography', 'organizerNotes'] as const).map(
              (key) =>
                fieldState(config, key) !== 'hidden' && (
                  <RegistrationTextarea
                    key={key}
                    label={
                      key === 'biography'
                        ? 'Sportlicher Werdegang'
                        : 'Hinweise an den Veranstalter'
                    }
                    required={fieldState(config, key) === 'required'}
                    value={driver[key]}
                    onChange={(event) =>
                      setDriver((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                  />
                ),
            )}
            <RegistrationCustomFieldsPreview fields={config.customFields} />
          </FormSection>
          <Disclosure label="Fahrzeug in der Vorschau">
            <FormSection title="Fahrzeug" variant="registration">
              {(['make', 'model', 'year', 'displacement'] as const).map(
                (key) => {
                  const locked = key === 'make' || key === 'model';
                  if (!locked && fieldState(config, key) === 'hidden')
                    return null;
                  const vehicleKey =
                    key === 'displacement' ? 'displacementCc' : key;
                  return (
                    <Field
                      key={key}
                      label={t[key]}
                      type={
                        key === 'year' || key === 'displacement'
                          ? 'number'
                          : 'text'
                      }
                      required={
                        locked || fieldState(config, key) === 'required'
                      }
                      value={vehicle[vehicleKey]}
                      onChange={(event) =>
                        setVehicle((current) => ({
                          ...current,
                          [vehicleKey]: event.target.value,
                        }))
                      }
                    />
                  );
                },
              )}
              {fieldState(config, 'requestedStartNumber') !== 'hidden' && (
                <Field
                  label="Wunsch-Startnummer"
                  required={
                    fieldState(config, 'requestedStartNumber') === 'required'
                  }
                  value={requestedNumber}
                  onChange={(event) => setRequestedNumber(event.target.value)}
                />
              )}
              <RegistrationVehicleDetailFields
                config={config}
                vehicle={vehicle}
                onChange={(patch) =>
                  setVehicle((current) => ({ ...current, ...patch }))
                }
                t={t}
              />
              {fieldState(config, 'vehicleImage') !== 'hidden' && (
                <Field
                  label="Fahrzeugbild"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required={fieldState(config, 'vehicleImage') === 'required'}
                  hint="Nur Vorschau · die Datei wird nicht hochgeladen."
                />
              )}
            </FormSection>
          </Disclosure>
        </div>
      </AppSection>
    </AppPreviewCard>
  );
}
