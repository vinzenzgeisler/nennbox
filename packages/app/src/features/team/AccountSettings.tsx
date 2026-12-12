import { MobileAccountSettings } from './MobileAccountSettings.js';
import './mobile-settings.css';
import { LegalTextsSettings } from '../legal/LegalTextsSettings.js';
import { ParticipantNotificationSettings } from '../participant-notifications/ParticipantNotificationSettings.js';
import { useEffect, useState, type ReactNode } from 'react';
import {
  useCompactTouch,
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
  const compact = useCompactTouch();
  const [section, setSection] = useState(() =>
    window.location.hash.startsWith('#legal-texts') ? 'legal' : 'overview',
  );
  useEffect(() => {
    const openLegal = () => {
      if (window.location.hash.startsWith('#legal-texts')) setSection('legal');
    };
    window.addEventListener('hashchange', openLegal);
    return () => window.removeEventListener('hashchange', openLegal);
  }, []);
  if (compact)
    return (
      <MobileAccountSettings
        eventId={eventId}
        onNavigate={onNavigate}
        canManageModules={canManageModules}
      >
        {children}
      </MobileAccountSettings>
    );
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
            { id: 'legal', label: 'Rechtstexte' },
            { id: 'team', label: 'Team' },
            { id: 'notifications', label: 'E-Mail-Vorlagen' },
            { id: 'domain', label: 'Domain' },
          ]}
          activeId={section}
          onSelect={(id) => {
            if (
              id !== 'legal' &&
              window.location.hash.startsWith('#legal-texts')
            ) {
              const url = new URL(window.location.href);
              url.hash = '';
              window.history.replaceState(window.history.state, '', url);
            }
            setSection(id);
          }}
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
                title="Rechtstexte"
                description="Vorlagen prüfen, anpassen und ausdrücklich übernehmen"
                onClick={() => setSection('legal')}
              />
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
      ) : section === 'legal' ? (
        <LegalTextsSettings />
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
