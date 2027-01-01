import { RegistrationValueHint } from './RegistrationValueHint.js';
import { LegalEnablingHint } from '../legal/LegalEnablingHint.js';
import {
  Disclosure,
  AppValueRow,
  AppCheckbox,
  AppSection,
  AppChip,
  AppSettingsFields,
  SegmentedControl,
  type SegmentedOption,
} from '@nennbox/ui';
import type { RegistrationFormConfig } from '@nennbox/contracts';

type FieldState = RegistrationFormConfig['fields']['dateOfBirth']['state'];

const fieldGroups: Array<{
  title: string;
  collapsed?: boolean;
  keys: Array<keyof RegistrationFormConfig['fields']>;
}> = [
  {
    title: 'Fahrer',
    keys: ['dateOfBirth', 'country', 'phone'],
  },
  {
    title: 'Weitere Fahrerangaben',
    collapsed: true,
    keys: [
      'street',
      'postalCode',
      'city',
      'licenseNumber',
      'publicationPreference',
      'biography',
      'organizerNotes',
    ],
  },
  {
    title: 'Fahrzeug und Start',
    collapsed: true,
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
  {
    title: 'Notfall und Gesundheit',
    collapsed: true,
    keys: ['emergencyContact', 'bloodGroup'],
  },
];

const dateOfBirthHint =
  'Alter und Erziehungsberechtigte werden nur geprüft, wenn ein Geburtsdatum angegeben wird. Ein Mindestalter der Organisation lehnt Nennungen ohne Geburtsdatum ab.';
const changeRightsHint =
  'Änderungsrechte gelten nach dem Absenden im Fahrer-Portal. Blutgruppe und Notfallkontakt können Teilnehmende unabhängig davon jederzeit löschen.';

const stateOptions: Array<SegmentedOption<FieldState>> = [
  { value: 'hidden', label: 'Aus' },
  { value: 'optional', label: 'Freiwillig' },
  { value: 'required', label: 'Pflicht' },
];

export function RegistrationFormOptions({
  config,
  updateConfig,
  fieldLabels,
  group: selection = 'all',
}: {
  config: RegistrationFormConfig;
  updateConfig: (
    updater: (current: RegistrationFormConfig) => RegistrationFormConfig,
  ) => void;
  fieldLabels: Record<string, string>;
  group?: 'all' | 'primary' | 'secondary';
}) {
  return (
    <div className="nb-app-stack">
      {fieldGroups
        .filter(
          (group) =>
            selection === 'all' ||
            (selection === 'secondary' ? group.collapsed : !group.collapsed),
        )
        .map((group) => {
          const content = (
            <AppSection
              key={group.title}
              title={group.title}
              hideTitle={group.collapsed === true}
            >
              <AppSettingsFields appearance="card">
                {group.title === 'Fahrer' && (
                  <AppValueRow label="Name und E-Mail">
                    <AppChip>Immer Pflicht</AppChip>
                  </AppValueRow>
                )}
                {group.keys.map((key) => {
                  const label = fieldLabels[key] ?? key;
                  return (
                    <div key={key}>
                      {key === 'bloodGroup' && (
                        <LegalEnablingHint kind="health" />
                      )}
                      {key === 'vehicleImage' && (
                        <LegalEnablingHint kind="media" />
                      )}
                      <RegistrationValueHint area="fields" field={key} />
                      <AppValueRow
                        label={label}
                        hint={
                          key === 'dateOfBirth' &&
                          config.fields.dateOfBirth.state !== 'required'
                            ? dateOfBirthHint
                            : undefined
                        }
                      >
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
                    </div>
                  );
                })}
              </AppSettingsFields>
              {group.title === 'Notfall und Gesundheit' && (
                <p>{changeRightsHint}</p>
              )}
            </AppSection>
          );
          return group.collapsed ? (
            <Disclosure key={group.title} label={group.title}>
              {content}
            </Disclosure>
          ) : (
            content
          );
        })}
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
