import { AppSection, AppTextInput } from '@nennbox/ui';
import type { SetupDraft } from './eventSetupApi.js';

export function RegistrationWindowFields({
  draft,
  setDraft,
  busy,
}: {
  draft: SetupDraft;
  setDraft: (update: (draft: SetupDraft) => SetupDraft) => void;
  busy: boolean;
}) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <AppSection appearance="card" title="Nennzeitraum">
      <p>
        Alle Uhrzeiten in {zone}. Ohne Nennbeginn ist die Nennung nach dem
        Öffnen sofort möglich; ohne Nennschluss bleibt sie bis zum manuellen
        Schließen offen.
      </p>
      <AppTextInput
        type="datetime-local"
        step="1"
        name="registration-opens-at"
        label="Nennbeginn"
        value={draft.registrationOpensAt ?? ''}
        disabled={busy}
        onChange={(event) =>
          setDraft((current) => ({
            ...current,
            registrationOpensAt: event.target.value,
          }))
        }
      />
      <AppTextInput
        type="datetime-local"
        step="1"
        name="registration-closes-at"
        label="Nennschluss"
        value={draft.registrationClosesAt ?? ''}
        disabled={busy}
        hint="Zum Nennschluss werden keine neuen Nennungen mehr angenommen. Zum Wiederöffnen einen abgelaufenen Nennschluss zuerst verlängern oder entfernen."
        onChange={(event) =>
          setDraft((current) => ({
            ...current,
            registrationClosesAt: event.target.value,
          }))
        }
      />
    </AppSection>
  );
}
