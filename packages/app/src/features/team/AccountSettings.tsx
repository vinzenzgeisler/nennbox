import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AppSettingsLayout,
  MobilePageHeader,
  useCompactTouch,
  useHeldHeight,
} from '@nennbox/ui';
import { AdminRouteError } from '../shell/AdminRouteStatus.js';
import { useEventScoped } from '../shell/SessionPermissions.js';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { LegalTextsSettings } from '../legal/LegalTextsSettings.js';
import { EventTemplateSettings } from '../messages/EventTemplateSettings.js';
import { ParticipantNotificationSettings } from '../participant-notifications/ParticipantNotificationSettings.js';
import { TeamView } from './TeamView.js';
import { EventPaymentSettings } from '../event-setup/EventPaymentSettings.js';
import { DomainSettings } from '../domain/DomainSettings.js';
import { ClubSettings } from '../club/ClubSettings.js';
import { AppearanceSettings } from '../appearance/AppearanceSettings.js';
import { ClubMemorySettings } from '../participant-memory/ClubMemorySettings.js';
import { PrintSettingsEditor } from '../print-documents/PrintSettingsEditor.js';
import { SecuritySettings } from '../security/SecuritySettings.js';
import { SessionLifetimeSettings } from '../security/SessionLifetimeSettings.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { SettingsOverview } from './SettingsOverview.js';
import { SettingsNavigation } from './SettingsNavigation.js';
import {
  readSettingsLocation,
  writeSettingsLocation,
  settingsSectionOffered,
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
  const eventScoped = useEventScoped();
  const shell = useContext(MobileShellContext);
  const [location, setLocation] = useState(readSettingsLocation);
  const content = useRef<HTMLDivElement>(null);
  const [heldRef, holdOnClick] = useHeldHeight<HTMLDivElement>(
    '.nb-app-settings-card, .nb-mgroup button, .nb-mgroup a, [aria-label^="Zurück"]',
  );
  useEffect(() => {
    const update = () => setLocation(readSettingsLocation());
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    window.addEventListener('nennbox:navigate', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
      window.removeEventListener('nennbox:navigate', update);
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
  const editor = !settingsSectionOffered(section, eventScoped) ? (
    <AdminRouteError code="404" />
  ) : section === 'club' ? (
    <ClubSettings />
  ) : section === 'appearance' ? (
    <AppearanceSettings key={eventId} eventId={eventId} />
  ) : section === 'memory' ? (
    <ClubMemorySettings />
  ) : section === 'legal' ? (
    <LegalTextsSettings />
  ) : section === 'team' ? (
    <TeamView />
  ) : section === 'notifications' ? (
    <>
      <EventTemplateSettings key={eventId} eventId={eventId} />
      {!eventScoped && <ParticipantNotificationSettings />}
    </>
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
      <SessionLifetimeSettings locale={detectAuthLocale()} />
      <p>
        Bestätigungsdauer: 5 Minuten. Sicherheitsrelevante Änderungen erfordern
        eine frische Bestätigung. Diese Dauer ist systemseitig festgelegt.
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
    <div className="nb-app-stack" ref={heldRef} onClickCapture={holdOnClick}>
      {compact && (
        <MobilePageHeader
          title={overview ? 'Einstellungen' : title}
          onBack={overview ? () => shell.navigate('overview') : back}
          backLabel={
            overview ? 'Zurück zur Übersicht' : 'Zurück zu Einstellungen'
          }
        />
      )}
      {compact ? (
        body
      ) : (
        <>
          <AppSettingsLayout
            navigation={
              <SettingsNavigation
                canManageModules={canManageModules}
                activeId={section}
                onSelect={(id) =>
                  id === 'overview' ? back() : open(id as SettingsSection)
                }
              />
            }
          >
            {body}
          </AppSettingsLayout>
        </>
      )}
    </div>
  );
}
