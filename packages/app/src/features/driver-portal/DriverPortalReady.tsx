import { DriverPortalLifecycle } from './DriverPortalLifecycle.js';
import { PortalTickets } from '../tickets/PortalTickets.js';
import { Banner, Button } from '@nennbox/ui';
import type { View } from './driverPortalTypes.js';
import { DriverPortalPayment } from './DriverPortalPayment.js';
import { isHealthField } from './portalChangeFields.js';
import { DriverPortalEntry } from './DriverPortalEntry.js';
import { DriverPortalOverview } from './DriverPortalOverview.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import type { PortalChangeActions } from './driverPortalTypes.js';
export function DriverPortalReady({
  view,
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
}: {
  view: View;
  working: boolean;
  upload: (entryId: string, typeKey: string, file: File) => Promise<void>;
  changeActions: PortalChangeActions;
  pay: () => Promise<void>;
  checkoutOpen: boolean;
  cancelPayment: () => Promise<void>;
  setWithdrawId: (id: string) => void;
  onLogout: () => void;
  onLogoutAll: () => void;
  onUnlock: () => void;
  onEmailChange?: () => void;
}) {
  const { locale } = usePortalLocale();
  const t = portalTranslations[locale];
  const pending = (view.changes ?? []).filter(
    (change) =>
      change.status === 'pending' &&
      (!isHealthField(change.fieldKey) || view.healthConsent === true),
  );
  const missing = view.entries.flatMap((entry) =>
    entry.documents
      .filter(
        () =>
          !['withdrawn', 'rejected'].includes(entry.statusCategory) &&
          view.eventStatus !== 'archived',
      )
      .filter(
        (doc) =>
          doc.required &&
          (doc.status === 'missing' || doc.status === 'rejected'),
      )
      .map((doc) => ({ entry, doc })),
  );
  return (
    <>
      <DriverPortalLifecycle view={view} />
      <DriverPortalOverview view={view} missing={missing.length} />
      {view.eventStatus !== 'archived' &&
        (missing.length > 0 ? (
          <Banner
            tone="warning"
            title={`${t.missingPrefix} ${missing[0]!.doc.name}`}
          >
            <span>{t.missingHint}</span>
            <a href={`#entry-${missing[0]!.entry.id}`}>{t.uploadLink}</a>
          </Banner>
        ) : (
          <Banner tone="success" title={t.documentsCurrent}>
            {t.changesHint}
          </Banner>
        ))}
      {pending.length > 0 && (
        <Banner tone="warning" title={`${pending.length} ${t.pending}`}>
          {t.approvalHint}
          <a href={`#entry-${pending[0]!.entryId}`}>{t.requestsLink}</a>
        </Banner>
      )}
      {view.stepUpLocked === true && view.eventStatus !== 'archived' && (
        <Banner tone="warning" title={t.stepUpTitle}>
          {t.challengeHint}{' '}
          <Button variant="text" onClick={onUnlock}>
            {t.stepUpUnlock}
          </Button>
        </Banner>
      )}
      <div className="driver-portal-grid">
        <div className="driver-portal-main">
          {view.entries.map((entry) => (
            <DriverPortalEntry
              key={entry.id}
              entry={entry}
              view={view}
              working={working}
              upload={upload}
              changeActions={changeActions}
              setWithdrawId={setWithdrawId}
              onUnlock={onUnlock}
            />
          ))}
        </div>
        <aside className="driver-portal-side" id="portal-payment">
          {view.payment && (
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
          )}
          <section className="driver-portal-panel">
            <PortalTickets
              entries={view.entries}
              writable={view.eventStatus !== 'archived'}
            />
          </section>
          <section className="driver-portal-panel" id="portal-messages">
            <p className="driver-portal-eyebrow">{t.messages}</p>
            <h2>{t.organiser}</h2>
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
          </section>
        </aside>
      </div>
      {onEmailChange && view.eventStatus !== 'archived' && (
        <Button variant="text" onClick={onEmailChange}>
          {locale === 'de' ? 'E-Mail-Adresse ändern' : 'Change email address'}
        </Button>
      )}
      <Button variant="text" onClick={onLogout}>
        {t.logout}
      </Button>
      <Button variant="text" onClick={onLogoutAll}>
        {t.logoutAll}
      </Button>
    </>
  );
}
