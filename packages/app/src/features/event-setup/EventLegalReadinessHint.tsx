import { AppButton, AppNotice } from '@nennbox/ui';
import { defaultEventLanguages } from '@nennbox/contracts';
import type { SetupDraft } from './eventSetupApi.js';

const languageNames = {
  de: 'Deutsch',
  en: 'Englisch',
  cs: 'Tschechisch',
  pl: 'Polnisch',
};

/** Only authored event texts count. Organization adoptions need their own language repair. */
export function EventLegalReadinessHint({
  draft,
  onNavigate,
  termsAnchor,
}: {
  draft: SetupDraft;
  onNavigate?: ((id: string, eventId?: string) => void) | undefined;
  termsAnchor?: string | undefined;
}) {
  const terms = [
    ...(draft.consentTerms ?? []),
    ...((!draft.id || draft.consentTerms === undefined) && draft.terms.trim()
      ? [
          {
            key: 'participation',
            language: 'de' as const,
            text: draft.terms,
            required: true,
          },
        ]
      : []),
  ];
  const keys = new Set([
    'participation',
    ...terms.filter((term) => term.required !== false).map((term) => term.key),
  ]);
  const missing = (draft.languages ?? defaultEventLanguages).filter(
    (language) =>
      [...keys].some(
        (key) =>
          !terms.some(
            (term) =>
              term.key === key &&
              term.language === language &&
              term.text.trim(),
          ),
      ),
  );
  if (!missing.length) return null;
  return (
    <AppNotice tone="warning">
      <p>
        Für {missing.map((language) => languageNames[language]).join(', ')}{' '}
        fehlen noch Teilnahmebedingungen oder erforderliche Rechtstexte.
        Hinterlege für jede angebotene Sprache einen eigenen Text. Ein Text in
        einer anderen Sprache zählt nicht.
      </p>
      {draft.id ? (
        onNavigate && (
          <AppButton
            type="button"
            tone="secondary"
            onClick={() =>
              onNavigate(
                'account:registration:Teilnahmebedingungen%20und%20Einwilligungen',
                draft.id,
              )
            }
          >
            Rechtstexte bearbeiten
          </AppButton>
        )
      ) : termsAnchor ? (
        <a href={termsAnchor}>Deutsche Teilnahmebedingungen eintragen</a>
      ) : null}
      {!draft.id && (
        <p>
          Weitere Sprachfassungen kannst du nach dem Speichern unter
          Einstellungen → Nennformular eintragen.
        </p>
      )}
    </AppNotice>
  );
}
