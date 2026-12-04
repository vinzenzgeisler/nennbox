import type { EntryChange } from '@nennbox/contracts';
import { Button } from '@nennbox/ui';
import { displayChangeValue, portalFieldLabels } from './portalChangeFields.js';
const requestLabels = {
  pending: 'Wartet auf Freigabe',
  accepted: 'Freigegeben',
  rejected: 'Abgelehnt',
  withdrawn: 'Zurückgenommen',
};
export function DriverPortalChangeRequests({
  requests,
  working,
  withdraw,
}: {
  requests: EntryChange[];
  working: boolean;
  withdraw: (changeId: string) => Promise<void>;
}) {
  return (
    <>
      {' '}
      {requests.length > 0 && (
        <section aria-label="Deine Änderungsanträge">
          <h3>Deine Änderungsanträge</h3>
          <ul className="driver-portal-messages">
            {requests.map((change) => (
              <li key={change.id}>
                <strong>
                  {portalFieldLabels[change.fieldKey]} ·{' '}
                  {requestLabels[change.status]}
                </strong>
                <p>
                  Bisher: {displayChangeValue(change.oldValue)} → Beantragt:{' '}
                  {displayChangeValue(change.newValue)}
                </p>
                <p>
                  <time dateTime={change.requestedAt}>
                    {new Date(change.requestedAt).toLocaleDateString('de-DE')}
                  </time>
                  {change.decidedAt && (
                    <>
                      {' '}
                      · Entscheidung am{' '}
                      <time dateTime={change.decidedAt}>
                        {new Date(change.decidedAt).toLocaleDateString('de-DE')}
                      </time>
                    </>
                  )}
                  {change.decidedBy && <> · {change.decidedBy}</>}
                </p>
                {change.status === 'pending' && (
                  <p>Bis zur Freigabe gilt der bisherige Wert.</p>
                )}
                {change.status === 'accepted' && (
                  <p>Der freigegebene Wert gilt jetzt.</p>
                )}
                {change.status === 'rejected' && (
                  <p>
                    Der bisherige Wert bleibt gültig. Grund:{' '}
                    {change.decisionReason}
                  </p>
                )}
                {change.effect === 'class' && (
                  <p>Die Änderung kann deine Klasse beeinflussen.</p>
                )}
                {change.status === 'pending' && (
                  <Button
                    variant="text"
                    disabled={working}
                    onClick={() => void withdraw(change.id)}
                  >
                    Antrag zurücknehmen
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
