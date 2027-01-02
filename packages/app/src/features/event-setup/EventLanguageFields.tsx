import { useId } from 'react';
import { AppCheckbox, AppChoiceGroup } from '@nennbox/ui';
import { defaultEventLanguages } from '@nennbox/contracts';
import type { SetupDraft } from './eventSetupApi.js';
import { EventLegalReadinessHint } from './EventLegalReadinessHint.js';

/** Configuration only: CS/PL remain unavailable until participant flows are ready. */
export function EventLanguageFields({
  draft,
  setDraft,
  onNavigate,
  termsAnchor,
}: {
  draft: SetupDraft;
  setDraft: (update: (draft: SetupDraft) => SetupDraft) => void;
  onNavigate?: ((id: string, eventId?: string) => void) | undefined;
  termsAnchor?: string | undefined;
}) {
  const hintId = useId();
  const languages = draft.languages ?? [...defaultEventLanguages];
  const selectable = defaultEventLanguages;
  return (
    <div className="nb-app-stack">
      <p id={hintId}>
        Mindestens eine Sprache auswählen. Die Auswahl gilt für Teilnehmende,
        nicht für die Verwaltung. Eigene Inhalte und Teilnahmebedingungen müssen
        in jeder angebotenen Sprache vorliegen. Tschechisch und Polnisch sind
        noch in Vorbereitung.
      </p>
      <AppChoiceGroup label="Angebotene Sprachen">
        {selectable.map((locale) => (
          <AppCheckbox
            key={locale}
            label={locale === 'de' ? 'Deutsch' : 'Englisch'}
            checked={languages.includes(locale)}
            disabled={
              languages.includes(locale) &&
              selectable.filter((item) => languages.includes(item)).length <= 1
            }
            aria-describedby={hintId}
            onChange={(event) => {
              const checked = event.target.checked;
              setDraft((current) => {
                const previous = current.languages ?? [
                  ...defaultEventLanguages,
                ];
                const next = checked
                  ? [...new Set([...previous, locale])]
                  : previous.filter((item) => item !== locale);
                return next.length ? { ...current, languages: next } : current;
              });
            }}
          />
        ))}
        <AppCheckbox
          label="Tschechisch · in Vorbereitung"
          checked={languages.includes('cs')}
          disabled
          aria-describedby={hintId}
        />
        <AppCheckbox
          label="Polnisch · in Vorbereitung"
          checked={languages.includes('pl')}
          disabled
          aria-describedby={hintId}
        />
      </AppChoiceGroup>
      <EventLegalReadinessHint
        draft={draft}
        onNavigate={onNavigate}
        termsAnchor={termsAnchor}
      />
    </div>
  );
}
