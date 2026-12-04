import { useEffect, useState, type FormEvent } from 'react';
import { Banner, Button, TextInput, Textarea } from '@nennbox/ui';
import type { SetupCopy } from './setup-copy.js';
import { loadClub, saveClub, type ClubDetails } from './setupApi.js';

const empty: ClubDetails = {
  name: '',
  address: '',
  imprintUrl: '',
  privacyUrl: '',
};

const validUrl = (value: string) => {
  if (!value.trim()) return true;
  try {
    return ['https:', 'http:'].includes(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
};

/** Club name, address and legal links: what mails and documents print about the club. */
export function ClubStep({
  copy,
  onSaved,
}: {
  copy: SetupCopy;
  onSaved: () => void;
}) {
  const [details, setDetails] = useState<ClubDetails>(empty);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    let active = true;
    void loadClub().then((club) => {
      if (!active) return;
      if (club) setDetails(club);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);
  const set = (key: keyof ClubDetails) => (value: string) =>
    setDetails((current) => ({ ...current, [key]: value }));
  const nameError =
    touched && !details.name.trim() ? copy.clubNameRequired : undefined;
  const urlError = (value: string) =>
    touched && !validUrl(value) ? copy.clubUrlInvalid : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (
      !details.name.trim() ||
      !validUrl(details.imprintUrl) ||
      !validUrl(details.privacyUrl)
    )
      return;
    setBusy(true);
    setFailed(false);
    if (await saveClub(details)) onSaved();
    else setFailed(true);
    setBusy(false);
  }

  if (!loaded) return <p role="status">{copy.clubLoading}</p>;

  return (
    <form className="nb-signin-form" noValidate onSubmit={submit}>
      <h1>{copy.clubTitle}</h1>
      <p className="nb-signin-lead">{copy.clubLead}</p>
      <TextInput
        label={copy.clubName}
        hint={copy.clubNameHint}
        error={nameError}
        name="club-name"
        autoComplete="organization"
        autoFocus
        required
        value={details.name}
        onChange={(event) => set('name')(event.target.value)}
      />
      <Textarea
        label={copy.clubAddress}
        hint={copy.clubAddressHint}
        name="club-address"
        autoComplete="street-address"
        rows={3}
        value={details.address}
        onChange={(event) => set('address')(event.target.value)}
      />
      <TextInput
        label={copy.clubImprint}
        hint={copy.clubLegalHint}
        error={urlError(details.imprintUrl)}
        name="club-imprint"
        type="url"
        inputMode="url"
        value={details.imprintUrl}
        onChange={(event) => set('imprintUrl')(event.target.value)}
      />
      <TextInput
        label={copy.clubPrivacy}
        error={urlError(details.privacyUrl)}
        name="club-privacy"
        type="url"
        inputMode="url"
        value={details.privacyUrl}
        onChange={(event) => set('privacyUrl')(event.target.value)}
      />
      {failed && <Banner tone="error">{copy.clubSaveFailed}</Banner>}
      <Button type="submit" size={48} disabled={busy}>
        {busy ? copy.clubSaving : copy.clubSave}
      </Button>
    </form>
  );
}
