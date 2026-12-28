import { DriverPortalLifecycle } from './DriverPortalLifecycle.js';
import { PortalTickets } from '../tickets/PortalTickets.js';
import {
  Button,
  ParticipantBackLink,
  ParticipantCard,
  ParticipantHeading,
  Stack,
} from '@nennbox/ui';
import type { View, PortalChangeActions } from './driverPortalTypes.js';
import type { PortalPage } from './usePortalPage.js';
import { DriverPortalPayment } from './DriverPortalPayment.js';
import { isHealthField } from './portalChangeFields.js';
import { DriverPortalEntry } from './DriverPortalEntry.js';
import { DriverPortalOverview } from './DriverPortalOverview.js';
import { DriverPortalDocuments } from './DriverPortalDocuments.js';
import { DriverPortalSettings } from './DriverPortalSettings.js';
import { DriverPortalChangeRequests } from './DriverPortalChangeRequests.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';

export function DriverPortalReady({
  view,
  page = 'overview',
  working,
  upload,
  changeActions,
  pay,
  checkoutOpen,
  cancelPayment,
  setWithdrawId,
  onLogout,
  onLogoutAll,
  onUnlock,
  onEmailChange,
  onLocaleChange,
}: {
  view: View;
  page?: PortalPage;
  working: boolean;
  upload: (
    entryId: string,
    typeKey: string,
    file: File,
  ) => Promise<boolean | void>;
  changeActions: PortalChangeActions;
  pay: () => Promise<void>;
  checkoutOpen: boolean;
  cancelPayment: () => Promise<void>;
  setWithdrawId: (id: string) => void;
  onLogout: () => void;
  onLogoutAll: () => void;
  onUnlock: () => void;
  onEmailChange?: () => void;
  onLocaleChange?: (locale: 'de' | 'en') => void;
}) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const t = portalTranslations[locale];
  const missing = view.entries.flatMap((entry) =>
    entry.documents.filter(
      (doc) =>
        !['withdrawn', 'rejected'].includes(entry.statusCategory) &&
        view.eventStatus !== 'archived' &&
        doc.required &&
        ['missing', 'rejected'].includes(doc.status),
    ),
  );
  return (
    <Stack gap={6}>
      {page !== 'overview' && (
        <ParticipantBackLink href="#portal-overview">
          {de ? 'Zurück zur Übersicht' : 'Back to overview'}
        </ParticipantBackLink>
      )}
      <DriverPortalLifecycle view={view} />
      <div hidden={page !== 'overview'}>
        <DriverPortalOverview view={view} missing={missing.length} />
      </div>
      <div hidden={page !== 'entry'} id="portal-starts">
        <Stack gap={6}>
          <ParticipantHeading
            eyebrow={view.eventName}
            title={de ? 'Deine Nennung' : 'Your entry'}
            description={
              de
                ? 'Dein Status und deine Angaben für jeden Start.'
                : 'Your status and details for each entry.'
            }
          />
          <div id="portal-data">
            <Stack gap={6}>
              {view.entries.map((entry) => (
                <DriverPortalEntry
                  key={entry.id}
                  entry={entry}
                  view={view}
                  working={working}
                  changeActions={changeActions}
                  setWithdrawId={setWithdrawId}
                  onUnlock={onUnlock}
                />
              ))}
            </Stack>
          </div>
          <ParticipantCard title={t.waiver}>
            <p>{t.waiverHint}</p>
          </ParticipantCard>
        </Stack>
      </div>
      <div hidden={page !== 'documents'}>
        <DriverPortalDocuments view={view} working={working} upload={upload} />
      </div>
      <div hidden={page !== 'requests'}>
        <Stack gap={6}>
          <ParticipantHeading
            eyebrow={view.eventName}
            title={de ? 'Deine Änderungsanträge' : 'Your change requests'}
            description={
              de
                ? 'Hier siehst du, was beantragt wurde und was das Nennbüro entschieden hat.'
                : 'See what was requested and what the entry office decided.'
            }
          />
          {view.entries.map((entry) => (
            <ParticipantCard
              key={entry.id}
              title={entry.vehicle + ' · ' + entry.className}
            >
              <DriverPortalChangeRequests
                requests={(view.changes ?? []).filter(
                  (change) =>
                    change.entryId === entry.id &&
                    (!isHealthField(change.fieldKey) ||
                      view.healthConsent === true),
                )}
                working={working}
                withdraw={(id) => changeActions.withdraw(entry.id, id)}
              />
            </ParticipantCard>
          ))}
        </Stack>
      </div>
      <div hidden={page !== 'payment'} id="portal-payment">
        <Stack gap={6}>
          <ParticipantHeading
            eyebrow={view.eventName}
            title={
              de ? 'Deine Zahlungen und Belege' : 'Your payments and receipts'
            }
          />
          {view.payment ? (
            <DriverPortalPayment
              payment={view.payment}
              waitlisted={
                view.entries.length > 0 &&
                view.entries.every(
                  (entry) => entry.statusCategory === 'waitlisted',
                )
              }
              working={working}
              pay={pay}
              checkoutOpen={checkoutOpen}
              cancelPayment={cancelPayment}
            />
          ) : (
            <ParticipantCard
              title={de ? 'Keine Zahlung fällig' : 'No payment due'}
            >
              <p>
                {de
                  ? 'Für deine Anmeldung liegt hier keine Zahlungsforderung vor.'
                  : 'There is no payment request for your registration here.'}
              </p>
            </ParticipantCard>
          )}
        </Stack>
      </div>
      <div hidden={page !== 'messages'} id="portal-messages">
        <Stack gap={6}>
          <ParticipantHeading
            eyebrow={view.eventName}
            title={de ? 'Nachrichten und Fragen' : 'Messages and questions'}
          />
          <ParticipantCard title={t.organiser}>
            {view.messages.length ? (
              <ul className="driver-portal-messages">
                {view.messages.map((message, index) => (
                  <li key={index}>
                    <strong>{message.subject}</strong>
                    <p>{message.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t.noMessages}</p>
            )}
          </ParticipantCard>
          <ParticipantCard>
            <PortalTickets
              entries={view.entries}
              writable={view.eventStatus !== 'archived'}
            />
          </ParticipantCard>
        </Stack>
      </div>
      <div hidden={page !== 'settings'}>
        <DriverPortalSettings
          view={view}
          working={working}
          onEmailChange={onEmailChange}
          onUnlock={onUnlock}
          onLogout={onLogout}
          onLogoutAll={onLogoutAll}
          onLocaleChange={onLocaleChange}
        />
      </div>
      {view.entries.length === 0 && (
        <ParticipantCard title={de ? 'Noch keine Nennung' : 'No entry yet'}>
          <p>
            {de
              ? 'Über diesen Zugang ist aktuell keine Nennung verfügbar.'
              : 'No entry is currently available through this access.'}
          </p>
          <Button variant="text" onClick={onLogout}>
            {t.logout}
          </Button>
        </ParticipantCard>
      )}
    </Stack>
  );
}
