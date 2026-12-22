import { Dialog, AppButton, AppSection } from '@nennbox/ui';
import { AccountProfile } from '../security/AccountProfile.js';
import { SecuritySettings } from '../security/SecuritySettings.js';
import { SupportPage } from '../support/SupportPage.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { ShellEventPicker, type EventOption } from './ShellEventPicker.js';

export type ProfileDialog =
  'account' | 'security' | 'devices' | 'events' | 'help' | 'support' | null;
export function ProfileDialogs({
  mode,
  onClose,
  events,
  activeEvent,
  canAdmin,
  onNewEvent,
  onEventChange,
}: {
  mode: ProfileDialog;
  onClose: () => void;
  events: EventOption[];
  activeEvent: string;
  canAdmin: boolean;
  onNewEvent?: (() => void) | undefined;
  onEventChange?: ((id: string) => void) | undefined;
}) {
  if (!mode) return null;
  const locale = detectAuthLocale();
  const english = locale === 'en';
  const titles = english
    ? {
        account: 'Account · Name & language',
        security: 'Passkeys & password',
        devices: 'Signed-in devices',
        events: 'Switch event',
        help: 'Help',
        support: 'NENNBOX support',
      }
    : {
        account: 'Konto · Name & Sprache',
        security: 'Passkeys & Passwort',
        devices: 'Angemeldete Geräte',
        events: 'Veranstaltung wechseln',
        help: 'Hilfe',
        support: 'NENNBOX-Support',
      };
  return (
    <Dialog
      appearance="app"
      open
      title={titles[mode]}
      closeLabel={english ? 'Close' : 'Schließen'}
      onClose={onClose}
    >
      {mode === 'account' ? (
        <AccountProfile
          onSaved={() =>
            window.dispatchEvent(new Event('nennbox:profile-updated'))
          }
        />
      ) : mode === 'security' || mode === 'devices' ? (
        <SecuritySettings locale={locale} section={mode} />
      ) : mode === 'events' ? (
        <ShellEventPicker
          events={events}
          activeEvent={activeEvent}
          canAdmin={canAdmin}
          onNewEvent={
            onNewEvent
              ? () => {
                  onClose();
                  onNewEvent();
                }
              : undefined
          }
          onEventChange={(id) => {
            onClose();
            onEventChange?.(id);
          }}
        />
      ) : mode === 'support' ? (
        <SupportPage />
      ) : (
        <AppSection
          title={english ? 'Guides' : 'Anleitungen'}
          description={
            english
              ? 'Documentation for your club and installation.'
              : 'Dokumentation für deinen Verein und diese Installation.'
          }
        >
          <AppButton
            onClick={() =>
              window.open(
                'https://github.com/vinzenzgeisler/nennbox/blob/main/docs/getting-started/community-local.md',
                '_blank',
                'noopener,noreferrer',
              )
            }
          >
            {english ? 'Open user guide' : 'Vereinsanleitung öffnen'}
          </AppButton>
          <AppButton
            onClick={() =>
              window.open(
                'https://github.com/vinzenzgeisler/nennbox/tree/main/docs/self-hosting',
                '_blank',
                'noopener,noreferrer',
              )
            }
          >
            {english ? 'Self-hosting help' : 'Hilfe zum Selbstbetrieb'}
          </AppButton>
        </AppSection>
      )}
    </Dialog>
  );
}
