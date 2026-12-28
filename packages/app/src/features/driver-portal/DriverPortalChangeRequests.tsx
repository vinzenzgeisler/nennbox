import { usePortalLocale } from './PortalLocale.js';
import type { EntryChange } from '@nennbox/contracts';
import {
  Button,
  DetailNote,
  EmptyState,
  FormGrid,
  RegistrationCard,
  StatusLabel,
} from '@nennbox/ui';
import { displayChangeValue } from './portalChangeFields.js';

export function DriverPortalChangeRequests({
  requests,
  working,
  withdraw,
}: {
  requests: EntryChange[];
  working: boolean;
  withdraw: (changeId: string) => Promise<void>;
}) {
  const { locale, t } = usePortalLocale();
  const date = (value: string) =>
    new Date(value).toLocaleDateString(locale === 'de' ? 'de-DE' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  return (
    <section aria-label={t.changeRequests} className="nb-public-form">
      <h2>{t.changeRequests}</h2>
      <DetailNote>{t.pendingExplanation}</DetailNote>
      {requests.length === 0 ? (
        <EmptyState
          title={
            locale === 'de'
              ? 'Noch keine Änderungsanträge'
              : 'No change requests yet'
          }
        />
      ) : (
        <FormGrid variant="registration">
          {requests.map((change) => (
            <RegistrationCard
              key={change.id}
              title={t.fieldLabels[change.fieldKey]}
              action={
                <StatusLabel
                  status={
                    change.status === 'pending'
                      ? 'in_progress'
                      : change.status === 'accepted'
                        ? 'done'
                        : change.status === 'rejected'
                          ? 'rejected'
                          : 'not_relevant'
                  }
                  label={t.requestLabels[change.status]}
                />
              }
            >
              <time dateTime={change.requestedAt}>
                {date(change.requestedAt)}
              </time>
              <p>
                {t.previous} {displayChangeValue(change.oldValue)} →{' '}
                {t.requested} {displayChangeValue(change.newValue)}
              </p>
              {change.status === 'pending' && <p>{t.pendingExplanation}</p>}
              {change.status === 'accepted' && <p>{t.acceptedExplanation}</p>}
              {change.status === 'rejected' && (
                <div>
                  <strong>{t.rejectedExplanation}</strong>
                  <p>{change.decisionReason}</p>
                </div>
              )}
              {(change.decidedAt || change.decidedBy) && (
                <DetailNote>
                  {change.decidedAt && (
                    <>
                      {t.decidedOn}{' '}
                      <time dateTime={change.decidedAt}>
                        {date(change.decidedAt)}
                      </time>
                    </>
                  )}
                  {change.decidedAt && change.decidedBy && ' · '}
                  {change.decidedBy}
                </DetailNote>
              )}
              {change.effect === 'class' && <p>{t.classEffect}</p>}
              {change.status === 'pending' && (
                <Button
                  variant="text"
                  disabled={working}
                  onClick={() => void withdraw(change.id)}
                >
                  {t.withdrawRequest}
                </Button>
              )}
            </RegistrationCard>
          ))}
        </FormGrid>
      )}
    </section>
  );
}
