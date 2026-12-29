import { useContext, useEffect, useState, type ReactNode } from 'react';
import { MobileGlyph, MobilePageHeader, MobileRow } from '@nennbox/ui';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { LegalTextsSettings } from '../legal/LegalTextsSettings.js';
import { ParticipantNotificationSettings } from '../participant-notifications/ParticipantNotificationSettings.js';
import { TeamView } from './TeamView.js';
import { EventPaymentSettings } from '../event-setup/EventPaymentSettings.js';
import { DomainSettings } from '../domain/DomainSettings.js';
import { ClubSettings } from '../club/ClubSettings.js';

const labels: Record<string, string> = {
  overview: 'Einstellungen',
  registration: 'Nennformular',
  payments: 'Zahlungsarten',
  club: 'Vereinsdaten',
  legal: 'Rechtstexte',
  team: 'Team und Rollen',
  notifications: 'E-Mail-Vorlagen',
  domain: 'Domain',
};

export function MobileAccountSettings({
  children,
  eventId,
  onNavigate,
  canManageModules,
}: {
  children: ReactNode;
  eventId: string;
  onNavigate?: ((id: string) => void) | undefined;
  canManageModules: boolean;
}) {
  const shell = useContext(MobileShellContext);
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
  const select = (id: string) => {
    if (id !== 'legal' && window.location.hash.startsWith('#legal-texts')) {
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState(window.history.state, '', url);
    }
    setSection(id);
  };
  const row = (id: string, title = labels[id]!, navigate = false) => (
    <MobileRow
      key={id}
      title={title}
      value={<MobileGlyph name="chevron" className="nb-mrow-chevron" />}
      onOpen={() => (navigate ? onNavigate?.(id) : select(id))}
    />
  );
  return (
    <div className="nb-app-stack">
      <MobilePageHeader
        title={labels[section]!}
        onBack={() =>
          section === 'overview'
            ? shell.navigate('overview')
            : select('overview')
        }
        backLabel={
          section === 'overview'
            ? 'Zurück zur Übersicht'
            : 'Zurück zu Einstellungen'
        }
      />
      {section === 'overview' ? (
        <>
          <section aria-label="Diese Veranstaltung">
            <h2 className="nb-mobile-settings-label">Diese Veranstaltung</h2>
            <ul className="nb-mrows nb-mgroup">
              {onNavigate &&
                row('setup', 'Eckdaten, Klassen und Gebühren', true)}
              {onNavigate && row('workflow', 'Nennungsablauf', true)}
              {row('registration')}
              {eventId && row('payments')}
            </ul>
          </section>
          <section aria-label="Verein">
            <h2 className="nb-mobile-settings-label">Verein</h2>
            <ul className="nb-mrows nb-mgroup">
              {row('club')}
              {row('legal')}
              {row('team')}
              {row('notifications')}
              {row('domain')}
              {canManageModules && onNavigate && row('modules', 'Module', true)}
            </ul>
          </section>
        </>
      ) : section === 'registration' ? (
        children
      ) : section === 'payments' ? (
        <EventPaymentSettings key={eventId} eventId={eventId} />
      ) : section === 'club' ? (
        <ClubSettings />
      ) : section === 'legal' ? (
        <LegalTextsSettings />
      ) : section === 'team' ? (
        <TeamView />
      ) : section === 'notifications' ? (
        <ParticipantNotificationSettings />
      ) : (
        <DomainSettings />
      )}
    </div>
  );
}
