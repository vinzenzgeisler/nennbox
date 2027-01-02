import { useEffect, useState } from 'react';
import {
  AppActions,
  AppButton,
  AppCheckbox,
  AppNotice,
  AppSection,
  AppSelect,
  AppTextarea,
  AppTextInput,
} from '@nennbox/ui';
import { loadTerms, type SetupConsent } from '../event-setup/eventSetupApi.js';
import { saveConsentTerms } from '../event-setup/eventSetupTermsApi.js';

export function RegistrationConsentSettings({ eventId }: { eventId: string }) {
  return eventId ? <ConsentEditor key={eventId} eventId={eventId} /> : null;
}

function ConsentEditor({ eventId }: { eventId: string }) {
  const [terms, setTerms] = useState<SetupConsent[]>([]);
  const [original, setOriginal] = useState<SetupConsent[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void loadTerms(eventId, controller.signal)
      .then(({ terms = [] }) => {
        if (controller.signal.aborted) return;
        setTerms(terms);
        setOriginal(terms);
        setState('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('error');
      });
    return () => controller.abort();
  }, [eventId]);
  if (state === 'loading')
    return <p role="status">Einwilligungen werden geladen …</p>;
  if (state === 'error')
    return (
      <AppNotice tone="error">
        Einwilligungen konnten nicht geladen werden. Bitte die Ansicht erneut
        öffnen.
      </AppNotice>
    );
  const update = (index: number, patch: Partial<SetupConsent>) =>
    setTerms((current) =>
      current.map((term, position) =>
        position === index ? { ...term, ...patch } : term,
      ),
    );
  const valid =
    terms.length <= 30 &&
    terms.every(
      (term) =>
        term.key.trim().length > 0 &&
        term.key.trim().length <= 80 &&
        term.text.trim().length > 0 &&
        term.text.trim().length <= 20000,
    ) &&
    new Set(terms.map((term) => `${term.key}:${term.language}`)).size ===
      terms.length;
  const save = async () => {
    if (busy || !valid) return;
    setBusy(true);
    setNotice(null);
    try {
      const saved = await saveConsentTerms(eventId, terms, original);
      setTerms(saved.terms);
      setOriginal(saved.terms);
      setNotice({ tone: 'success', text: 'Einwilligungen gespeichert.' });
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Einwilligungen konnten nicht gespeichert werden.',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <AppSection
      title="Teilnahmebedingungen und Einwilligungen"
      description="Für jede angebotene Sprache eigene Teilnahmebedingungen und erforderliche Einwilligungen hinterlegen. Änderungen veröffentlichen eine neue Version; bestehende Zustimmungen bleiben dokumentiert. Vorbereitete tschechische und polnische Rechtstexte schalten das öffentliche Formular nicht frei."
    >
      {terms.map((term, index) => (
        <AppSection
          key={index}
          title={`Einwilligung ${index + 1}`}
          description="Schlüssel und Sprache ordnen den Text zu. Lege fest, ob die Zustimmung erforderlich ist."
        >
          <AppTextInput
            label="Schlüssel"
            maxLength={80}
            value={term.key}
            disabled={
              busy ||
              original.some(
                (item) =>
                  item.key === term.key && item.language === term.language,
              )
            }
            hint="Zum Beispiel participation, privacy oder health. Je Sprache nur einmal."
            onChange={(event) => update(index, { key: event.target.value })}
          />
          <AppSelect
            label="Sprache"
            value={term.language}
            disabled={
              busy ||
              original.some(
                (item) =>
                  item.key === term.key && item.language === term.language,
              )
            }
            onChange={(event) =>
              update(index, {
                language: event.target.value as SetupConsent['language'],
              })
            }
          >
            <option value="de">Deutsch</option>
            <option value="en">English</option>
            <option value="cs">Čeština · vorbereitet</option>
            <option value="pl">Polski · vorbereitet</option>
          </AppSelect>
          <AppTextarea
            label="Text der Einwilligung"
            maxLength={20000}
            value={term.text}
            rows={7}
            disabled={busy}
            onChange={(event) => update(index, { text: event.target.value })}
          />
          <AppCheckbox
            label="Zustimmung erforderlich"
            checked={term.required}
            disabled={busy}
            onChange={(event) =>
              update(index, { required: event.target.checked })
            }
          />
          <AppButton
            type="button"
            tone="danger"
            disabled={busy}
            onClick={() =>
              setTerms((current) =>
                current.filter((_, position) => position !== index),
              )
            }
          >
            Einwilligung entfernen
          </AppButton>
        </AppSection>
      ))}
      {!valid && (
        <AppNotice tone="warning">
          Jede Einwilligung braucht einen Text und einen eindeutigen Schlüssel
          je Sprache.
        </AppNotice>
      )}
      <AppActions>
        <AppButton
          type="button"
          disabled={busy || terms.length >= 30}
          onClick={() =>
            setTerms((current) => [
              ...current,
              {
                key: '',
                version: '1',
                language: 'de',
                text: '',
                hash: '',
                required: true,
              },
            ])
          }
        >
          Einwilligung hinzufügen
        </AppButton>
        <AppButton
          type="button"
          tone="primary"
          disabled={busy || !valid}
          onClick={() => void save()}
        >
          Einwilligungen speichern
        </AppButton>
      </AppActions>
      {notice && <AppNotice tone={notice.tone}>{notice.text}</AppNotice>}
    </AppSection>
  );
}
