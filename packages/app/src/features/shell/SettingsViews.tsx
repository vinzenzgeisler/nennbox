import {
  AppNotice,
  AppSettingsLayout,
  MobilePageHeader,
  useCompactTouch,
} from '@nennbox/ui';
import { Fragment, useRef, type ReactNode } from 'react';
import { readSettingsLocation } from '../team/settingsIndex.js';
import { useSettingFocus } from '../team/useSettingFocus.js';
import { AccountSettings } from '../team/AccountSettings.js';
import { AdminModules } from '../modules/AdminModules.js';
import { RegistrationFormSettings } from '../registration/RegistrationFormSettings.js';
import { EventDocumentSettings } from '../event-documents/EventDocumentSettings.js';
import { RegistrationConsentSettings } from '../registration/RegistrationConsentSettings.js';
import { EventSetup } from '../event-setup/EventSetup.js';
import { SettingsNavigation } from '../team/SettingsNavigation.js';

type Props = {
  archived?: boolean;
  publicEvent?: { slug: string; status: string } | undefined;
  onDeleted?: ((id: string) => void) | undefined;
  view: 'setup' | 'workflow' | 'modules' | 'account';
  navigate: (id: string) => void;
  eventId: string;
  canManageModules: boolean;
  onNewEvent: (templateId?: string) => void;
  onCreated: React.ComponentProps<typeof EventSetup>['onCreated'];
  onDocumentsSaved: () => void;
  onEventChange?: ((id: string) => void) | undefined;
};

/** Editors reachable only through settings: phones get a back header; desktop returns via the profile menu or breadcrumb. */
function Subpage({
  onBack,
  children,
  title,
  navigate,
  activeId,
  canManageModules = false,
}: {
  onBack: () => void;
  title: string;
  children: ReactNode;
  navigate?: (id: string) => void;
  activeId?: string;
  canManageModules?: boolean;
}) {
  const compact = useCompactTouch();
  const content = useRef<HTMLDivElement>(null);
  const location = readSettingsLocation();
  useSettingFocus(content, location.field, location.section);
  return (
    <div
      className={
        compact || !navigate || !activeId
          ? 'nb-app-stack'
          : 'nb-app-stack nb-app-view'
      }
      ref={content}
    >
      {compact && (
        <MobilePageHeader
          title={title}
          onBack={onBack}
          backLabel="Zurück zu Einstellungen"
        />
      )}
      {!compact && navigate && activeId ? (
        <AppSettingsLayout
          navigation={
            <SettingsNavigation
              activeId={activeId}
              canManageModules={canManageModules}
              onSelect={(id) => navigate('account:' + id)}
            />
          }
        >
          {children}
        </AppSettingsLayout>
      ) : (
        children
      )}
    </div>
  );
}

export function SettingsViews(props: Props) {
  const { view, navigate, eventId } = props;
  const back = () => navigate('account');
  if (view === 'setup' || view === 'workflow')
    return (
      <Subpage
        onBack={back}
        title={view === 'workflow' ? 'Nennungsablauf' : 'Veranstaltung'}
      >
        <EventSetup
          onNavigate={(target, selectedId) => {
            if (selectedId && selectedId !== eventId)
              props.onEventChange?.(selectedId);
            navigate(target);
          }}
          key={view + ':' + readSettingsLocation().field}
          initialView={
            view === 'workflow'
              ? /nummer|warteliste|nachrücken|bestätigungs/i.test(
                  readSettingsLocation().field,
                )
                ? 'numbers'
                : 'workflow'
              : 'event'
          }
          eventId={eventId}
          canManageModules={props.canManageModules}
          onNewEvent={props.onNewEvent}
          onCreated={props.onCreated}
          onDeleted={props.onDeleted}
        />
      </Subpage>
    );
  if (props.archived && view === 'account')
    return (
      <Subpage onBack={() => navigate('setup')} title="Einstellungen">
        <AppNotice>
          Diese Veranstaltung ist archiviert. Veranstaltungseinstellungen können
          nicht mehr bearbeitet werden.
        </AppNotice>
      </Subpage>
    );
  if (view === 'modules')
    return props.canManageModules ? (
      <Subpage
        onBack={back}
        title="Module"
        navigate={navigate}
        activeId="modules"
        canManageModules={props.canManageModules}
      >
        <AdminModules />
      </Subpage>
    ) : null;
  const participantView = readSettingsLocation().section === 'participant';
  return (
    <AccountSettings
      eventId={eventId}
      onNavigate={navigate}
      canManageModules={props.canManageModules}
      documents={
        <EventDocumentSettings
          key={eventId}
          eventId={eventId}
          onSaved={props.onDocumentsSaved}
        />
      }
    >
      <Fragment key={eventId}>
        <RegistrationFormSettings
          eventId={eventId}
          participant={participantView}
          publicEvent={participantView ? undefined : props.publicEvent}
          after={<RegistrationConsentSettings eventId={eventId} />}
        />
      </Fragment>
    </AccountSettings>
  );
}
