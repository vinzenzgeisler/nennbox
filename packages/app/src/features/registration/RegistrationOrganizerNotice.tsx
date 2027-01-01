import { AppButton, AppSection, AppTextarea } from '@nennbox/ui';
import { writeSettingsLocation } from '../team/settingsIndex.js';
import { appearanceCopy } from '../appearance/appearance-copy.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { RegistrationValueHint } from './RegistrationValueHint.js';

export function RegistrationOrganizerNotice({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = appearanceCopy[detectAuthLocale()].messages;
  return (
    <AppSection title={t.title}>
      <AppButton
        tone="ghost"
        onClick={() => writeSettingsLocation('appearance')}
      >
        {t.edit}
      </AppButton>
      <RegistrationValueHint area="organizerNotice" />
      <AppTextarea
        label="Hinweise des Veranstalters"
        maxLength={10000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </AppSection>
  );
}
