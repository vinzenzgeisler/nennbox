import { ParticipantNotificationSettings } from '../participant-notifications/ParticipantNotificationSettings.js';
import { useState, type ReactNode } from 'react';
import {
  AppSettingsLayout,
  AppSettingsNav,
  AppSection,
  AppGrid,
  AppSettingsCard,
} from '@nennbox/ui';
import { TeamView } from './TeamView.js';
import { EventPaymentSettings } from '../event-setup/EventPaymentSettings.js';
import { DomainSettings } from '../domain/DomainSettings.js';
import { ClubSettings } from '../club/ClubSettings.js';

export function AccountSettings({
  children,
  eventId = '',
  onNavigate,
  canManageModules = false,
}: {
  children: ReactNode;
  eventId?: string;
  onNavigate?: (id: string) => void;
  canManageModules?: boolean;
}) {
  const [section, setSection] = useState('overview');
  const eventSettings = [
    {
      label: 'Eckdaten, Klassen und Gebühren',
      text: 'Name, Datum, Klassen, Startgeld',
      target: 'setup',
    },
    {
      label: 'Nennungsablauf',
      text: 'Was nach dem Abschicken passiert',
      target: 'workflow',
    },
  ];
  return (
    <AppSettingsLayout
      navigation={
        <AppSettingsNav
          items={[
            { id: 'overview', label: 'Alle Einstellungen' },
            { id: 'registration', label: 'Nennformular' },
            { id: 'payments', label: 'Zahlungsarten' },
            { id: 'club', label: 'Vereinsdaten' },
            { id: 'team', label: 'Team' },
            { id: 'notifications', label: 'E-Mail-Vorlagen' },
            { id: 'domain', label: 'Domain' },
          ]}
          activeId={section}
          onSelect={setSection}
        />
      }
    >
      {section === 'overview' ? (
        <div className="nb-app-stack">
          <AppSection
            title="Diese Veranstaltung"
            description="Alles, was einmal eingerichtet wird."
          >
            <AppGrid columns="two">
              {onNavigate &&
                eventSettings.map(({ label, text, target }) => (
                  <AppSettingsCard
                    key={target}
                    title={label}
                    description={text}
                    onClick={() => onNavigate(target)}
                  />
                ))}
              <AppSettingsCard
                title="Nennformular"
                description="Felder, Änderungsrechte, Optionen, Unterlagen und Einwilligungen"
                onClick={() => setSection('registration')}
              />
              {eventId && (
                <AppSettingsCard
                  title="Zahlungsarten"
                  description="Überweisung und Lastschrift, Bankverbindung"
                  onClick={() => setSection('payments')}
                />
              )}
            </AppGrid>
          </AppSection>
          <AppSection title="Verein">
            <AppGrid columns="two">
              <AppSettingsCard
                title="Vereinsdaten"
                description="Name, Anschrift, Impressum und Datenschutz"
                onClick={() => setSection('club')}
              />
              <AppSettingsCard
                title="Team und Rollen"
                description="Wer was darf, wer eingeladen ist"
                onClick={() => setSection('team')}
              />
              <AppSettingsCard
                title="E-Mail-Vorlagen"
                description="Texte der Mails an Teilnehmende"
                onClick={() => setSection('notifications')}
              />
              <AppSettingsCard
                title="Domain"
                description="Adresse, DNS und HTTPS-Zertifikat prüfen"
                onClick={() => setSection('domain')}
              />
              {canManageModules && onNavigate && (
                <AppSettingsCard
                  title="Module"
                  description="Zusatzfunktionen ein- und ausschalten"
                  onClick={() => onNavigate('modules')}
                />
              )}
            </AppGrid>
          </AppSection>
        </div>
      ) : section === 'club' ? (
        <ClubSettings />
      ) : section === 'team' ? (
        <TeamView />
      ) : section === 'notifications' ? (
        <ParticipantNotificationSettings />
      ) : section === 'domain' ? (
        <DomainSettings />
      ) : section === 'payments' ? (
        eventId ? (
          <EventPaymentSettings key={eventId} eventId={eventId} />
        ) : (
          <p>Wähle zuerst eine Veranstaltung.</p>
        )
      ) : (
        children
      )}
    </AppSettingsLayout>
  );
}
