import { LegalEnablingHint } from '../legal/LegalEnablingHint.js';
import {
  AppNotice,
  AppValueRow,
  AppCheckbox,
  AppSection,
  SegmentedControl,
  type SegmentedOption,
} from '@nennbox/ui';
import {
  changeRightKeys,
  type ChangeRightKey,
  type RegistrationFormConfig,
} from '@nennbox/contracts';
import { RegistrationChangeRight } from './RegistrationChangeRight.js';

type FieldState = RegistrationFormConfig['fields']['dateOfBirth']['state'];

const fieldGroups: Array<{
  title: string;
  keys: Array<keyof RegistrationFormConfig['fields']>;
}> = [
  {
    title: 'Fahrer',
    keys: [
      'dateOfBirth',
      'phone',
      'street',
      'postalCode',
      'city',
      'country',
      'emergencyContact',
      'bloodGroup',
      'licenseNumber',
      'publicationPreference',
      'biography',
      'organizerNotes',
    ],
  },
  {
    title: 'Fahrzeug und Start',
    keys: [
      'requestedStartNumber',
      'make',
      'model',
      'year',
      'displacement',
      'cylinders',
      'transponderNumber',
      'vehiclePassNumber',
      'owner',
      'history',
      'vehicleImage',
    ],
  },
];

const stateOptions: Array<SegmentedOption<FieldState>> = [
  { value: 'hidden', label: 'Aus' },
  { value: 'optional', label: 'Freiwillig' },
  { value: 'required', label: 'Pflicht' },
];

export function RegistrationFormOptions({
  config,
  updateConfig,
  fieldLabels,
}: {
  config: RegistrationFormConfig;
  updateConfig: (
    updater: (current: RegistrationFormConfig) => RegistrationFormConfig,
  ) => void;
  fieldLabels: Record<string, string>;
}) {
  return (
    <div className="nb-app-stack">
      <AppSection
        title="Identität"
        description="Vorname, Nachname und E-Mail werden bei jeder Nennung benötigt. Die E-Mail-Adresse ist nicht über das Fahrer-Portal änderbar."
      >
        {(['firstName', 'lastName'] as const).map((field) => (
          <RegistrationChangeRight
            key={field}
            label={field === 'firstName' ? 'Vorname' : 'Nachname'}
            value={config.changeRights[field]}
            onChange={(value) =>
              updateConfig((current) => ({
                ...current,
                changeRights: { ...current.changeRights, [field]: value },
              }))
            }
          />
        ))}
      </AppSection>
      {fieldGroups.map((group) => (
        <AppSection key={group.title} title={group.title}>
          {group.keys.map((key) => {
            const label = fieldLabels[key] ?? key;
            return (
              <div key={key}>
                {key === 'bloodGroup' && <LegalEnablingHint kind="health" />}
                {key === 'vehicleImage' && <LegalEnablingHint kind="media" />}
                <AppValueRow label={label}>
                  <SegmentedControl
                    appearance="app"
                    label={label}
                    value={config.fields[key].state}
                    options={stateOptions}
                    onChange={(state) =>
                      updateConfig((current) => ({
                        ...current,
                        fields: { ...current.fields, [key]: { state } },
                      }))
                    }
                  />
                </AppValueRow>
                {changeRightKeys.includes(key as ChangeRightKey) && (
                  <RegistrationChangeRight
                    label={label}
                    value={config.changeRights[key as ChangeRightKey]}
                    onChange={(value) =>
                      updateConfig((current) => ({
                        ...current,
                        changeRights: { ...current.changeRights, [key]: value },
                      }))
                    }
                  />
                )}
              </div>
            );
          })}
        </AppSection>
      ))}
      <p>
        Änderungsrechte gelten nach dem Absenden im Fahrer-Portal. Blutgruppe
        und Notfallkontakt können Teilnehmende unabhängig davon jederzeit
        löschen.
      </p>
      {config.fields.dateOfBirth.state !== 'required' && (
        <AppNotice tone="warning">
          Alter und Erziehungsberechtigte werden nur geprüft, wenn ein
          Geburtsdatum angegeben wird. Ein Mindestalter der Organisation lehnt
          Nennungen ohne Geburtsdatum ab.
        </AppNotice>
      )}
    </div>
  );
}

export function RegistrationFeatureOptions({
  config,
  updateConfig,
}: {
  config: RegistrationFormConfig;
  updateConfig: (
    updater: (current: RegistrationFormConfig) => RegistrationFormConfig,
  ) => void;
}) {
  return (
    <AppSection title="Veranstaltungsoptionen">
      <AppCheckbox
        label="Beifahrer"
        checked={config.features.passenger}
        onChange={(event) =>
          updateConfig((current) => ({
            ...current,
            features: { ...current.features, passenger: event.target.checked },
          }))
        }
      />
      <AppCheckbox
        label="Ersatzfahrzeug"
        checked={config.features.spareVehicle}
        onChange={(event) =>
          updateConfig((current) => ({
            ...current,
            features: {
              ...current.features,
              spareVehicle: event.target.checked,
            },
          }))
        }
      />
      <AppCheckbox
        label="Mehrere Starts"
        checked={config.features.multipleEntries}
        onChange={(event) =>
          updateConfig((current) => ({
            ...current,
            features: {
              ...current.features,
              multipleEntries: event.target.checked,
            },
          }))
        }
      />
    </AppSection>
  );
}
