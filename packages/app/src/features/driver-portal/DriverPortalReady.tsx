import { Banner, Button, FileUpload } from '@nennbox/ui';
import type { View } from './driverPortalTypes.js';
import { DriverPortalPayment } from './DriverPortalPayment.js';
import { isHealthField } from './portalChangeFields.js';
import { DriverPortalChanges } from './DriverPortalChanges.js';
import type { PortalChangeActions } from './driverPortalTypes.js';
const statusLabels: Record<string, string> = {
  pending: 'In Prüfung',
  accepted: 'Zugelassen',
  rejected: 'Abgelehnt',
  waitlisted: 'Warteliste',
  withdrawn: 'Zurückgezogen',
};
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
}) {
  const pending = (view.changes ?? []).filter(
    (change) =>
      change.status === 'pending' &&
      (!isHealthField(change.fieldKey) || view.healthConsent === true),
  );
  const missing = view.entries.flatMap((entry) =>
    entry.documents
      .filter(
        (doc) =>
          doc.required &&
          (doc.status === 'missing' || doc.status === 'rejected'),
      )
      .map((doc) => ({ entry, doc })),
  );
  return (
    <>
      {missing.length > 0 ? (
        <Banner
          tone="warning"
          title={`Dir fehlt noch: ${missing[0]!.doc.name}`}
        >
          <span>
            Du kannst die Unterlage direkt unten bei deiner Nennung hochladen.
          </span>
          <a href={`#entry-${missing[0]!.entry.id}`}>Jetzt hochladen →</a>
        </Banner>
      ) : (
        <Banner
          tone="success"
          title="Deine Unterlagen sind auf dem aktuellen Stand"
        >
          Du siehst hier alle Änderungen zu deiner Nennung.
        </Banner>
      )}
      {pending.length > 0 && (
        <Banner
          tone="warning"
          title={`${pending.length} Änderung(en) warten auf Freigabe`}
        >
          Bis zur Entscheidung des Nennbüros gelten die bisherigen Angaben.
          <a href={`#entry-${pending[0]!.entryId}`}>
            Änderungsanträge ansehen →
          </a>
        </Banner>
      )}
      <div className="driver-portal-grid">
        <div className="driver-portal-main">
          {view.entries.map((entry) => (
            <section
              className="driver-portal-panel"
              id={`entry-${entry.id}`}
              key={entry.id}
              aria-labelledby={`entry-title-${entry.id}`}
            >
              <p className="driver-portal-eyebrow">NENNUNG</p>
              <div className="driver-portal-entry-heading">
                <h2 id={`entry-title-${entry.id}`}>{entry.driverName}</h2>
                <span className="driver-portal-status">
                  {entry.statusLabelDe ||
                    statusLabels[entry.statusCategory] ||
                    'In Prüfung'}
                </span>
              </div>
              <p>
                {entry.className} · {entry.vehicle}
              </p>
              <p>
                <strong>Startnummer:</strong>{' '}
                {entry.startNumber ?? 'Noch nicht vergeben'}
              </p>
              {entry.statusCategory === 'waitlisted' && (
                <p>
                  <strong>Warteliste ({entry.className}):</strong>{' '}
                  {entry.waitlistPosition != null
                    ? `Platz ${entry.waitlistPosition}`
                    : 'Position wird noch ermittelt'}
                </p>
              )}
              {entry.notes.length > 0 && (
                <section aria-label="Hinweise vom Veranstalter">
                  <h3>Hinweise vom Veranstalter</h3>
                  <ul className="driver-portal-messages">
                    {entry.notes.map((note) => (
                      <li key={note.id}>
                        <p>{note.body}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <h3>Unterlagen</h3>
              {entry.documents.length ? (
                <ul className="driver-portal-docs">
                  {entry.documents.map((doc) => (
                    <li key={doc.key}>
                      <div>
                        <strong>{doc.name}</strong>
                        <span>
                          {doc.status === 'missing'
                            ? 'Fehlt noch'
                            : doc.status === 'rejected'
                              ? `Abgelehnt${doc.rejectionReason ? `: ${doc.rejectionReason}` : ''}`
                              : doc.status === 'reviewed'
                                ? 'Geprüft'
                                : 'Hochgeladen – wird geprüft'}
                        </span>
                      </div>
                      {entry.statusCategory !== 'withdrawn' && (
                        <FileUpload
                          label={
                            doc.status === 'missing' ||
                            doc.status === 'rejected'
                              ? 'Jetzt hochladen'
                              : 'Erneut hochladen'
                          }
                          accept="application/pdf,image/jpeg,image/png"
                          disabled={working}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void upload(entry.id, doc.key, file);
                            event.target.value = '';
                          }}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  Für diese Veranstaltung sind keine Unterlagen angefordert.
                </p>
              )}
              <DriverPortalChanges
                entry={entry}
                view={view}
                working={working}
                actions={changeActions}
              />
              {entry.statusCategory !== 'withdrawn' && (
                <Button variant="text" onClick={() => setWithdrawId(entry.id)}>
                  Nennung zurückziehen
                </Button>
              )}
            </section>
          ))}
        </div>
        <aside className="driver-portal-side">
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
            <p className="driver-portal-eyebrow">NACHRICHTEN</p>
            <h2>Vom Veranstalter</h2>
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
              <p>Noch keine Nachrichten.</p>
            )}
          </section>
        </aside>
      </div>
      <Button variant="text" onClick={onLogout}>
        Abmelden
      </Button>
    </>
  );
}
