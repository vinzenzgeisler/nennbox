import { useEffect, useRef, useState } from 'react';
import {
  AppView,
  AppSection,
  AppActions,
  AppButton,
  AppNotice,
  AppSelect,
  AppTextInput,
} from '@nennbox/ui';
import {
  adminFetch,
  restoreAdminSession,
  type AuthLocale,
} from '../../auth.js';
import { detectAuthLocale, storeAuthLocale } from '../signin/signin-copy.js';
import './security.css';

const copy = {
  de: {
    title: 'Persönliche Angaben',
    name: 'Anzeigename',
    language: 'Sprache',
    save: 'Speichern',
    saving: 'Wird gespeichert…',
    saved: 'Angaben gespeichert.',
    loading: 'Angaben werden geladen…',
    error: 'Angaben konnten nicht geladen oder gespeichert werden.',
    retry: 'Erneut versuchen',
    hint: 'Die Sprache gilt für die Anmeldung und dein Konto, nicht für den Verein.',
  },
  en: {
    title: 'Personal details',
    name: 'Display name',
    language: 'Language',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Details saved.',
    loading: 'Loading details…',
    error: 'Your details could not be loaded or saved.',
    retry: 'Try again',
    hint: 'The language applies to sign-in and your account, not to the club.',
  },
};
export type AccountProfileValue = { displayName: string; locale: AuthLocale };

/** Standalone own-account form. The shell can rerender its identity via onSaved. */
export function AccountProfile({
  locale,
  onSaved,
}: {
  locale?: AuthLocale;
  onSaved?: (profile: AccountProfileValue) => void;
}) {
  const [uiLocale, setUiLocale] = useState<AuthLocale>(
    locale ?? detectAuthLocale(),
  );
  const text = copy[uiLocale];
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<AuthLocale>(uiLocale);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const submitting = useRef(false);
  useEffect(() => {
    let active = true;
    void adminFetch('/auth/profile', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('profile-unavailable');
        const profile = (await response.json()) as AccountProfileValue;
        if (active) {
          setError(false);
          setName(profile.displayName);
          setLanguage(profile.locale);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      const response = await adminFetch('/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: name.trim(), locale: language }),
      });
      if (!response.ok) throw new Error('profile-unavailable');
      const profile = (await response.json()) as AccountProfileValue;
      storeAuthLocale(profile.locale);
      setUiLocale(profile.locale);
      setName(profile.displayName);
      await restoreAdminSession();
      setSaved(true);
      onSaved?.(profile);
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <div lang={uiLocale}>
      <AppView>
        <AppSection appearance="card" title={text.title}>
          {error && (
            <p role="alert">
              {text.error}{' '}
              {!loaded && (
                <AppButton
                  tone="ghost"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  {text.retry}
                </AppButton>
              )}
            </p>
          )}
          {saved && <AppNotice tone="success">{text.saved}</AppNotice>}
          {!loaded ? (
            !error && <p role="status">{text.loading}</p>
          ) : (
            <form
              className="nb-security-add"
              onSubmit={(event) => void save(event)}
            >
              <AppTextInput
                label={text.name}
                name="displayName"
                autoComplete="name"
                required
                maxLength={120}
                value={name}
                disabled={busy}
                onChange={(event) => {
                  setName(event.target.value);
                  setSaved(false);
                }}
              />
              <AppSelect
                label={text.language}
                name="locale"
                value={language}
                disabled={busy}
                onChange={(event) => {
                  setLanguage(event.target.value as AuthLocale);
                  setSaved(false);
                }}
              >
                <option value="de">Deutsch</option>
                <option value="en">English</option>
              </AppSelect>
              <p className="nb-security-hint">{text.hint}</p>
              <AppActions>
                <AppButton
                  type="submit"
                  tone="secondary"
                  disabled={busy || !name.trim()}
                >
                  {busy ? text.saving : text.save}
                </AppButton>
              </AppActions>
            </form>
          )}
        </AppSection>
      </AppView>
    </div>
  );
}
