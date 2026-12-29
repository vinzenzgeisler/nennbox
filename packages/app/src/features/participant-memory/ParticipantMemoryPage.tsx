import { useState } from 'react';
import type { RegistrationDraft } from '@nennbox/contracts';
import {
  Button,
  ParticipantBackLink,
  ParticipantCard,
  ParticipantHeading,
  ParticipantIdentity,
  ParticipantLanguage,
  ParticipantShell,
  Stack,
} from '@nennbox/ui';
import { Registration } from '../registration/Registration.js';
import { LegalLinks } from '../legal/PublicLegalText.js';
import { MemoryOffer } from './MemoryOffer.js';
import { MemorySettings } from './MemorySettings.js';
import { MemoryAccess } from './MemoryAccess.js';
import { loadMemoryOffer, memoryJson } from './memoryApi.js';
import { useMemoryLink } from './useMemoryLink.js';
import { passengerBrandStyle } from '../passenger/passengerBrand.js';

export function ParticipantMemoryPage({
  organizationId,
  organizationName,
  organizationLogo,
  eventSlug,
}: {
  organizationId: string;
  organizationName: string;
  organizationLogo?: string | undefined;
  eventSlug?: string | undefined;
}) {
  const [locale, setLocale] = useState<'de' | 'en'>(() =>
    new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'de',
  );
  const de = locale === 'de';
  const [params] = useState(() => new URLSearchParams(location.search));
  const target = params.get('event') ?? eventSlug;
  const entryId = params.get('entry') ?? undefined;
  const [vehicle, setVehicle] = useState<string | undefined>(
    () => params.get('vehicle') ?? undefined,
  );
  const deleteMode = location.pathname.replace(/\/$/, '').endsWith('/delete');
  const {
    token,
    phase,
    setPhase,
    authenticated,
    setAuthenticated,
    offer,
    setOffer,
    retry,
  } = useMemoryLink(deleteMode, target);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(false);
  const [showOffer, setShowOffer] = useState(
    Boolean(params.get('event') || token),
  );
  const [draft, setDraft] = useState<RegistrationDraft | null>(null);
  if (draft && target)
    return (
      <Registration
        organizationId={organizationId}
        eventSlug={target}
        defaultLocale={locale}
        initialDraft={draft}
        memoryImported
      />
    );
  const next = () => {
    if (target)
      location.assign(`/events/${encodeURIComponent(target)}/register`);
  };
  return (
    <div lang={locale} style={passengerBrandStyle}>
      <ParticipantShell
        brand={
          <ParticipantIdentity
            name={organizationName.trim() || 'NENNBOX'}
            logo={organizationLogo}
            href="/"
          />
        }
        tools={
          <ParticipantLanguage
            label={de ? 'Sprache' : 'Language'}
            value={locale}
            options={[
              { value: 'de', label: 'Deutsch' },
              { value: 'en', label: 'English' },
            ]}
            onChange={(value) => setLocale(value === 'en' ? 'en' : 'de')}
          />
        }
        tabs={[]}
        activeTab="settings"
        footer={
          <>
            <span>{organizationName} · NENNBOX</span>
            <LegalLinks locale={locale} />
          </>
        }
      >
        <Stack gap={6}>
          {phase === 'error' && (
            <ParticipantCard
              title={
                de
                  ? 'Zugang gerade nicht erreichbar'
                  : 'Access temporarily unavailable'
              }
            >
              <Stack gap={4}>
                <p role="alert">
                  {de
                    ? 'Der Zugang konnte gerade nicht geprüft werden. Es wurden keine Angaben übernommen.'
                    : 'Access could not be checked. No details were reused.'}
                </p>
                <Button variant="secondary" onClick={retry}>
                  {de ? 'Erneut versuchen' : 'Try again'}
                </Button>
              </Stack>
            </ParticipantCard>
          )}
          {phase === 'invalid' && !deleteMode && (
            <MemoryAccess locale={locale} />
          )}
          {target && (
            <ParticipantBackLink
              href={`/events/${encodeURIComponent(target)}/my-entry#portal-settings`}
            >
              {de ? 'Zurück zu den Einstellungen' : 'Back to settings'}
            </ParticipantBackLink>
          )}
          {phase === 'loading' && (
            <p role="status">
              {de ? 'Zugang wird bestätigt …' : 'Confirming access …'}
            </p>
          )}
          {phase === 'invalid' && (
            <ParticipantCard
              title={de ? 'Link nicht verfügbar' : 'Link unavailable'}
            >
              <p role="alert">
                {de
                  ? 'Dieser Link ist ungültig, abgelaufen oder bereits verwendet. Fordere bitte einen neuen persönlichen Link an.'
                  : 'This link is invalid, expired or already used. Please request a new personal link.'}
              </p>
            </ParticipantCard>
          )}
          {deleteMode ? (
            <ParticipantCard
              title={
                phase === 'deleted'
                  ? de
                    ? 'Gespeicherte Angaben gelöscht'
                    : 'Stored details deleted'
                  : de
                    ? 'Gespeicherte Angaben löschen?'
                    : 'Delete stored details?'
              }
            >
              <Stack gap={4}>
                <p>
                  {de
                    ? 'Nur das Gedächtnis dieses Vereins wird gelöscht und deine Einwilligung widerrufen. Bestehende Nennungen bleiben unverändert.'
                    : 'Only this club’s memory will be deleted and your consent withdrawn. Existing entries are unchanged.'}
                </p>
                {error && (
                  <p role="alert">
                    {de
                      ? 'Dieser Löschlink ist nicht verfügbar oder die Löschung konnte gerade nicht bestätigt werden. Bitte fordere einen neuen Link an.'
                      : 'This deletion link is unavailable or deletion could not be confirmed. Please request a new link.'}
                  </p>
                )}
                {phase !== 'deleted' && (
                  <Button
                    disabled={working || !token}
                    onClick={() => {
                      if (working) return;
                      setWorking(true);
                      setError(false);
                      void memoryJson('/delete', { token })
                        .then(() => setPhase('deleted'))
                        .catch(() => setError(true))
                        .finally(() => setWorking(false));
                    }}
                  >
                    {de ? 'Löschen und widerrufen' : 'Delete and withdraw'}
                  </Button>
                )}
              </Stack>
            </ParticipantCard>
          ) : (
            phase === 'ready' && (
              <>
                {showOffer && offer?.offer && target ? (
                  <MemoryOffer
                    key={vehicle ?? 'all'}
                    view={offer}
                    locale={locale}
                    eventSlug={target}
                    entryId={entryId}
                    selectedVehicle={vehicle}
                    onUse={setDraft}
                    onSkip={next}
                  />
                ) : (
                  <ParticipantHeading
                    title={
                      de
                        ? 'Meine Fahrzeuge und gespeicherte Angaben'
                        : 'My vehicles and stored details'
                    }
                  />
                )}
                {(!showOffer || !offer?.offer) && (
                  <MemorySettings
                    locale={locale}
                    onAuthenticated={setAuthenticated}
                    onChanged={() => {
                      setShowOffer(false);
                      if (target)
                        void loadMemoryOffer(target)
                          .then(setOffer)
                          .catch(() => setOffer(null));
                    }}
                    eventSlug={offer?.offer ? target : undefined}
                    onSelectVehicle={
                      offer?.offer
                        ? (id) => {
                            setVehicle(id);
                            setShowOffer(true);
                            window.scrollTo(0, 0);
                          }
                        : undefined
                    }
                  />
                )}
                {showOffer && offer?.offer && (
                  <Button
                    variant="secondary"
                    onClick={() => setShowOffer(false)}
                  >
                    {de
                      ? 'Einwilligung und gespeicherte Angaben verwalten'
                      : 'Manage consent and stored details'}
                  </Button>
                )}
                {target && !offer?.offer && (
                  <Button variant="secondary" onClick={next}>
                    {de
                      ? 'Ohne Übernahme zur Nennung'
                      : 'Continue to entry without reuse'}
                  </Button>
                )}
                {authenticated && (
                  <Button
                    variant="text"
                    disabled={working}
                    onClick={() => {
                      setWorking(true);
                      setError(false);
                      void memoryJson('/logout', {})
                        .then(() => {
                          setOffer(null);
                          setPhase('invalid');
                          location.assign('/participant-memory');
                        })
                        .catch(() => setError(true))
                        .finally(() => setWorking(false));
                    }}
                  >
                    {de ? 'Gedächtnis-Zugang beenden' : 'End memory access'}
                  </Button>
                )}
                {error && (
                  <p role="alert">
                    {de
                      ? 'Der Zugang konnte gerade nicht beendet werden. Bitte versuche es erneut.'
                      : 'Could not end access. Please try again.'}
                  </p>
                )}
              </>
            )
          )}
        </Stack>
      </ParticipantShell>
    </div>
  );
}
