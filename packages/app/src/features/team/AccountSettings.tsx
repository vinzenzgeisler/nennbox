import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AppButton,
  AppSettingsLayout,
  AppSettingsNav,
  MobilePageHeader,
  useCompactTouch,
} from '@nennbox/ui';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { LegalTextsSettings } from '../legal/LegalTextsSettings.js';
import { ParticipantNotificationSettings } from '../participant-notifications/ParticipantNotificationSettings.js';
import { TeamView } from './TeamView.js';
import { EventPaymentSettings } from '../event-setup/EventPaymentSettings.js';
import { DomainSettings } from '../domain/DomainSettings.js';
import { ClubSettings } from '../club/ClubSettings.js';
import { PrintSettingsEditor } from '../print-documents/PrintSettingsEditor.js';
import { SecuritySettings } from '../security/SecuritySettings.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { SettingsOverview } from './SettingsOverview.js';
import {
  readSettingsLocation,
  writeSettingsLocation,
  settingsSections,
  type SettingsSection,
} from './settingsIndex.js';
import { useSettingFocus } from './useSettingFocus.js';
import './mobile-settings.css';

export function AccountSettings({
  children,
  documents,
  eventId = '',
  onNavigate,
  canManageModules = false,
}: {
  children: ReactNode;
  documents?: ReactNode;
  eventId?: string;
  onNavigate?: (id: string) => void;
  canManageModules?: boolean;
}) {
  const compact = useCompactTouch();
  const shell = useContext(MobileShellContext);
  const [location, setLocation] = useState(readSettingsLocation);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => setLocation(readSettingsLocation());
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  useSettingFocus(content, location.field, location.section);
  const open = (section: SettingsSection, field = '') => {
    if (
      section === 'setup' ||
      section === 'workflow' ||
      section === 'modules'
    ) {
      onNavigate?.('account:' + section + ':' + encodeURIComponent(field));
      return;
    }
    writeSettingsLocation(section, field);
  };
  const back = () => writeSettingsLocation('overview');
  const section = location.section;
  const title =
    settingsSections.find((item) => item.id === section)?.title ??
    'Einstellungen';
  const editor =
    section === 'club' ? (
      <ClubSettings />
    ) : section === 'legal' ? (
      <LegalTextsSettings />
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
    ) : section === 'print' ? (
      eventId ? (
        <PrintSettingsEditor eventId={eventId} />
      ) : (
        <p>Wähle zuerst eine Veranstaltung.</p>
      )
    ) : section === 'security' ? (
      <>
        <p>
          Bestätigungsdauer: 5 Minuten. Sicherheitsrelevante Änderungen
          erfordern eine frische Bestätigung. Diese Dauer ist systemseitig
          festgelegt.
        </p>
        <SecuritySettings locale={detectAuthLocale()} />
      </>
    ) : section === 'documents' ? (
      documents
    ) : (
      children
    );
  const overview = section === 'overview';
  const body = (
    <div ref={content} className="nb-app-stack">
      {overview ? (
        <SettingsOverview
          key={eventId}
          eventId={eventId}
          canManageModules={canManageModules}
          onOpen={open}
        />
      ) : (
        editor
      )}
    </div>
  );
  return (
    <div className="nb-app-stack">
      {compact && (
        <MobilePageHeader
          title={overview ? 'Einstellungen' : title}
          onBack={overview ? () => shell.navigate('overview') : back}
          backLabel={overview ? 'Zurück zur Übersicht' : 'Alle Einstellungen'}
        />
      )}
      {overview ? (
        body
      ) : (
        <>
          {!compact && <AppButton onClick={back}>Alle Einstellungen</AppButton>}
          {compact ? (
            body
          ) : (
            <AppSettingsLayout
              navigation={
                <AppSettingsNav
                  items={[
                    { id: 'overview', label: 'Alle Einstellungen' },
                    ...settingsSections
                      .filter(
                        (item) =>
                          !['setup', 'workflow', 'modules'].includes(item.id),
                      )
                      .map((item) => ({ id: item.id, label: item.title })),
                  ]}
                  activeId={section}
                  onSelect={(id) =>
                    id === 'overview' ? back() : open(id as SettingsSection)
                  }
                />
              }
            >
              {body}
            </AppSettingsLayout>
          )}
        </>
      )}
    </div>
  );
}
