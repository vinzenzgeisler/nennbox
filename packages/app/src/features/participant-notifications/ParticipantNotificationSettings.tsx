import { useEffect, useState } from 'react';
import {
  ParticipantNotificationSettingsSchema,
  participantNotificationKeys,
  participantNotificationVariables,
  type ParticipantNotificationSettings as Settings,
  type ParticipantNotificationKey,
} from '@nennbox/contracts';
import {
  AppView,
  AppGrid,
  AppButton,
  AppCheckbox,
  AppNotice,
  AppSection,
  AppTextInput,
  AppTextarea,
  AppActions,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
const path = '/admin/organization/participant-notification-settings';
const labels: Record<ParticipantNotificationKey, string> = {
  accepted: 'Nennung zugelassen',
  rejected: 'Nennung abgelehnt',
  'payment-received': 'Zahlung eingegangen',
  refund: 'Rückerstattung',
  'document-rejected': 'Unterlage abgelehnt',
  'waitlist-promoted': 'Wartelistenangebot',
  'payment-reminder-1': 'Zahlungserinnerung (Stufe 1)',
  'payment-reminder-2': 'Zahlungserinnerung (Stufe 2)',
  'payment-methods-changed': 'Zahlungsinformationen geändert',
};
export function ParticipantNotificationSettings() {
  const canEdit = useSessionPermission('organization:update');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void adminFetch(path, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok)
          throw new Error('Vorlagen konnten nicht geladen werden.');
        const data = ParticipantNotificationSettingsSchema.parse(
          await response.json(),
        );
        if (active) setSettings(data);
      })
      .catch(() => {
        if (active) setError('Vorlagen konnten nicht geladen werden.');
      });
    return () => {
      active = false;
    };
  }, []);
  const update = (
    key: ParticipantNotificationKey,
    locale: 'de' | 'en',
    patch: Partial<Settings[ParticipantNotificationKey]['de']>,
  ) => {
    setSaved(false);
    setSettings((current) =>
      current
        ? {
            ...current,
            [key]: {
              ...current[key],
              [locale]: { ...current[key][locale], ...patch },
            },
          }
        : current,
    );
  };
  const save = async () => {
    if (!settings || busy || !canEdit) return;
    setError('');
    setSaved(false);
    if (!ParticipantNotificationSettingsSchema.safeParse(settings).success) {
      setError(
        'Bitte prüfe Betreff und Nachricht. Nur die angegebenen Variablen sind erlaubt; der Betreff darf keinen Zeilenumbruch enthalten.',
      );
      return;
    }
    setBusy(true);
    try {
      const response = await adminFetch(path, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!response.ok)
        throw new Error('Vorlagen konnten nicht gespeichert werden.');
      setSettings(
        ParticipantNotificationSettingsSchema.parse(await response.json()),
      );
      setSaved(true);
    } catch {
      setError(
        'Vorlagen konnten nicht gespeichert werden. Bitte prüfe deine Berechtigung und versuche es erneut.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Status-E-Mails">
      <AppView>
        <AppSection
          title="Status-E-Mails"
          description="Automatische Nachrichten an Teilnehmende. Einstellungen gelten für alle Veranstaltungen dieser Organisation."
        >
          <p>
            Variablen:{' '}
            {participantNotificationVariables
              .map((name) => `{{${name}}}`)
              .join(', ')}
            . Text wird ohne HTML versendet; Zeilenumbrüche bleiben erhalten.
            Der Link zu „Meine Nennung“ ist persönlich und öffnet die Nennung
            direkt.
          </p>
          {!canEdit && (
            <AppNotice>Nur Administratoren können Vorlagen ändern.</AppNotice>
          )}
          {error && <AppNotice tone="error">{error}</AppNotice>}
          {!settings && !error && (
            <p role="status">Vorlagen werden geladen …</p>
          )}
        </AppSection>
        {settings &&
          participantNotificationKeys.map((key) => (
            <AppSection appearance="card" key={key} title={labels[key]}>
              <AppGrid columns="two">
                {(['de', 'en'] as const).map((locale) => (
                  <fieldset
                    key={locale}
                    className="nb-app-stack"
                    disabled={!canEdit || busy}
                  >
                    <legend>{locale === 'de' ? 'Deutsch' : 'Englisch'}</legend>
                    <AppCheckbox
                      label={`${labels[key]} (${locale.toUpperCase()}) automatisch senden`}
                      checked={settings[key][locale].enabled}
                      onChange={(event) =>
                        update(key, locale, { enabled: event.target.checked })
                      }
                    />
                    <AppTextInput
                      label={`Betreff – ${labels[key]} (${locale.toUpperCase()})`}
                      maxLength={200}
                      value={settings[key][locale].subject}
                      onChange={(event) =>
                        update(key, locale, { subject: event.target.value })
                      }
                    />
                    <AppTextarea
                      label={`Nachricht – ${labels[key]} (${locale.toUpperCase()})`}
                      maxLength={20000}
                      rows={6}
                      value={settings[key][locale].text}
                      onChange={(event) =>
                        update(key, locale, { text: event.target.value })
                      }
                    />
                  </fieldset>
                ))}
              </AppGrid>
            </AppSection>
          ))}
        {canEdit && settings && (
          <AppActions>
            <AppButton
              tone="primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? 'Wird gespeichert …' : 'Vorlagen speichern'}
            </AppButton>
          </AppActions>
        )}
        {saved && <p role="status">Vorlagen gespeichert.</p>}
      </AppView>
    </section>
  );
}
