import {
  AppButton,
  AppNotice,
  MobilePageHeader,
  useCompactTouch,
} from '@nennbox/ui';
import { Fragment, type ReactNode } from 'react';
import { AccountSettings } from '../team/AccountSettings.js';
import { AdminModules } from '../modules/AdminModules.js';
import { RegistrationFormSettings } from '../registration/RegistrationFormSettings.js';
import { EventDocumentSettings } from '../event-documents/EventDocumentSettings.js';
import { RegistrationConsentSettings } from '../registration/RegistrationConsentSettings.js';
import { EventSetup } from '../event-setup/EventSetup.js';

type Props = {
  archived?: boolean;
  onDeleted?: ((id: string) => void) | undefined;
  view: 'setup' | 'workflow' | 'modules' | 'account';
  navigate: (id: string) => void;
  eventId: string;
  canManageModules: boolean;
  onNewEvent: (templateId?: string) => void;
  onCreated: React.ComponentProps<typeof EventSetup>['onCreated'];
  onDocumentsSaved: () => void;
};

/** Editors reachable only through settings keep one visible way back to the settings hub. */
function Subpage({
  onBack,
  children,
  title,
}: {
  onBack: () => void;
  title: string;
  children: ReactNode;
}) {
  const compact = useCompactTouch();
  return (
    <div className="nb-app-stack">
      {compact ? (
        <MobilePageHeader
          title={title}
          onBack={onBack}
          backLabel="Alle Einstellungen"
        />
      ) : (
        <AppButton onClick={onBack}>Alle Einstellungen</AppButton>
      )}
      {children}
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
          key={view}
          initialView={view === 'workflow' ? 'workflow' : 'event'}
          eventId={eventId}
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
      <Subpage onBack={back} title="Module">
        <AdminModules />
      </Subpage>
    ) : null;
  return (
    <AccountSettings
      eventId={eventId}
      onNavigate={navigate}
      canManageModules={props.canManageModules}
    >
      <Fragment key={eventId}>
        <RegistrationFormSettings eventId={eventId} />
        <EventDocumentSettings
          eventId={eventId}
          onSaved={props.onDocumentsSaved}
        />
        <RegistrationConsentSettings eventId={eventId} />
      </Fragment>
    </AccountSettings>
  );
}
