import { RegistrationValueHint } from './RegistrationValueHint.js';
import { AppSection, Disclosure } from '@nennbox/ui';
import {
  changeRightKeys,
  type RegistrationFormConfig,
} from '@nennbox/contracts';
import { RegistrationChangeRight } from './RegistrationChangeRight.js';
import { registrationFieldLabels } from './registrationFieldLabels.js';

export function RegistrationChangeRightsSettings({
  config,
  updateConfig,
}: {
  config: RegistrationFormConfig;
  updateConfig: (
    updater: (current: RegistrationFormConfig) => RegistrationFormConfig,
  ) => void;
}) {
  return (
    <Disclosure label="Änderungsrechte nach Nennung">
      <AppSection
        title="Änderungsrechte"
        description="Die E-Mail-Adresse ist nicht über das Fahrer-Portal änderbar. Blutgruppe und Notfallkontakt können Teilnehmende unabhängig davon jederzeit löschen."
      >
        {changeRightKeys.map((key) => (
          <div key={key}>
            <RegistrationValueHint area="changeRights" field={key} />
            <RegistrationChangeRight
              label={
                registrationFieldLabels[key] ??
                (key === 'firstName'
                  ? 'Vorname'
                  : key === 'lastName'
                    ? 'Nachname'
                    : key)
              }
              value={config.changeRights[key]}
              onChange={(value) =>
                updateConfig((current) => ({
                  ...current,
                  changeRights: { ...current.changeRights, [key]: value },
                }))
              }
            />
          </div>
        ))}
      </AppSection>
    </Disclosure>
  );
}
