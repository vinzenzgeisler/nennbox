import { usePortalLocale } from './PortalLocale.js';
import type { EntryChange } from '@nennbox/contracts';
import { Button } from '@nennbox/ui';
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
  return (
    <>
      {' '}
      {requests.length > 0 && (
        <section aria-label={t.changeRequests}>
          <h3>{t.changeRequests}</h3>
          <ul className="driver-portal-messages">
            {requests.map((change) => (
              <li key={change.id}>
                <strong>
                  {t.fieldLabels[change.fieldKey]} ·{' '}
                  {t.requestLabels[change.status]}
                </strong>
                <p>
                  {t.previous} {displayChangeValue(change.oldValue)} →{' '}
                  {t.requested} {displayChangeValue(change.newValue)}
                </p>
                <p>
                  <time dateTime={change.requestedAt}>
                    {new Date(change.requestedAt).toLocaleDateString(
                      locale === 'de' ? 'de-DE' : 'en-GB',
                    )}
                  </time>
                  {change.decidedAt && (
                    <>
                      {' '}
                      · {t.decidedOn}{' '}
                      <time dateTime={change.decidedAt}>
                        {new Date(change.decidedAt).toLocaleDateString(
                          locale === 'de' ? 'de-DE' : 'en-GB',
                        )}
                      </time>
                    </>
                  )}
                  {change.decidedBy && <> · {change.decidedBy}</>}
                </p>
                {change.status === 'pending' && <p>{t.pendingExplanation}</p>}
                {change.status === 'accepted' && <p>{t.acceptedExplanation}</p>}
                {change.status === 'rejected' && (
                  <p>
                    {t.rejectedExplanation} {change.decisionReason}
                  </p>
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
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
