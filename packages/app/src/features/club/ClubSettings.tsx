import { useEffect, useState, type FormEvent } from 'react';
import {
  AppView,
  Skeleton,
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppTextInput,
  AppTextarea,
} from '@nennbox/ui';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { setupCopy } from '../setup/setup-copy.js';
import { clubAddressMaxLength, validClubUrl } from '../setup/clubValidation.js';
import { loadClub, saveClub, type ClubDetails } from '../setup/setupApi.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { clubSettingsCopy } from './club-settings-copy.js';

const hintOf = (hint: string | undefined) => (hint ? { hint } : {});

/**
 * Club name, postal address and legal links after the first-start assistant. Same
 * fields, validation and endpoint as the assistant; only administrators can save.
 */
export function ClubSettings() {
  const canEdit = useSessionPermission('organization:update');
  const [locale] = useState(detectAuthLocale);
  const copy = setupCopy[locale];
  const text = clubSettingsCopy[locale];
  const [details, setDetails] = useState<ClubDetails | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [state, setState] = useState<'idle' | 'saved' | 'failed'>('idle');
  useEffect(() => {
    let active = true;
    void loadClub(true).then((club) => {
      if (!active) return;
      if (club) setDetails(club);
      else setLoadFailed(true);
    });
    return () => {
      active = false;
    };
  }, [revision]);
  const set = (key: keyof ClubDetails) => (value: string) => {
    setState('idle');
    setDetails((current) => (current ? { ...current, [key]: value } : current));
  };
  const locked = !canEdit || busy;
  const nameError =
    touched && !details?.name.trim() ? copy.clubNameRequired : undefined;
  const urlError = (value: string) =>
    touched && !validClubUrl(value) ? copy.clubUrlInvalid : undefined;
  const addressError =
    details && details.address.length > clubAddressMaxLength
      ? text.addressTooLong
      : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!details || busy || !canEdit) return;
    setTouched(true);
    if (
      !details.name.trim() ||
      addressError ||
      !validClubUrl(details.imprintUrl) ||
      !validClubUrl(details.privacyUrl)
    )
      return;
    setBusy(true);
    setState('idle');
    setState((await saveClub(details)) ? 'saved' : 'failed');
    setBusy(false);
  }

  return (
    <div lang={locale}>
      <AppView>
        <form
          className="nb-app-stack"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          <AppSection title={text.title} description={text.description}>
            {!canEdit && <AppNotice>{text.readOnly}</AppNotice>}
            {loadFailed && (
              <AppNotice tone="error">
                {text.loadFailed}
                <AppButton
                  type="button"
                  onClick={() => {
                    setLoadFailed(false);
                    setRevision((value) => value + 1);
                  }}
                >
                  {locale === 'de' ? 'Erneut versuchen' : 'Try again'}
                </AppButton>
              </AppNotice>
            )}
            {!details && !loadFailed && (
              <Skeleton label={text.loading} layout="form" />
            )}
            {details && (
              <>
                <AppSection
                  appearance="card"
                  title={text.identityTitle}
                  description={text.identityDescription}
                >
                  <AppTextInput
                    label={copy.clubName}
                    hint={nameError ?? copy.clubNameHint}
                    aria-invalid={nameError ? true : undefined}
                    disabled={locked}
                    name="club-name"
                    autoComplete="organization"
                    required
                    value={details.name}
                    onChange={(event) => set('name')(event.target.value)}
                  />
                  <AppTextarea
                    label={copy.clubAddress}
                    hint={addressError ?? text.addressHint}
                    aria-invalid={addressError ? true : undefined}
                    disabled={locked}
                    name="club-address"
                    autoComplete="street-address"
                    rows={3}
                    value={details.address}
                    onChange={(event) => set('address')(event.target.value)}
                  />
                </AppSection>
                <AppSection
                  appearance="card"
                  title={text.legalTitle}
                  description={text.legalDescription}
                >
                  <AppTextInput
                    label={copy.clubImprint}
                    hint={urlError(details.imprintUrl) ?? copy.clubLegalHint}
                    aria-invalid={
                      urlError(details.imprintUrl) ? true : undefined
                    }
                    disabled={locked}
                    name="club-imprint"
                    type="url"
                    inputMode="url"
                    value={details.imprintUrl}
                    onChange={(event) => set('imprintUrl')(event.target.value)}
                  />
                  <AppTextInput
                    label={copy.clubPrivacy}
                    {...hintOf(urlError(details.privacyUrl))}
                    aria-invalid={
                      urlError(details.privacyUrl) ? true : undefined
                    }
                    disabled={locked}
                    name="club-privacy"
                    type="url"
                    inputMode="url"
                    value={details.privacyUrl}
                    onChange={(event) => set('privacyUrl')(event.target.value)}
                  />
                </AppSection>
              </>
            )}
            {state === 'failed' && (
              <AppNotice tone="error">{text.saveFailed}</AppNotice>
            )}
          </AppSection>
          {canEdit && details && (
            <AppActions>
              <AppButton type="submit" tone="primary" disabled={busy}>
                {busy ? text.saving : text.save}
              </AppButton>
            </AppActions>
          )}
          {state === 'saved' && <p role="status">{text.saved}</p>}
        </form>
      </AppView>
    </div>
  );
}
