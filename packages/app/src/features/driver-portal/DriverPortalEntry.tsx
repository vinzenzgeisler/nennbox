import { useState } from 'react';
import { DriverPortalWaitlistOffer } from './DriverPortalWaitlistOffer.js';
import { Button, FileUpload } from '@nennbox/ui';
import type { Entry, View, PortalChangeActions } from './driverPortalTypes.js';
import { DriverPortalHealthDelete } from './DriverPortalHealthDelete.js';
import { DriverPortalChanges } from './DriverPortalChanges.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
export function DriverPortalEntry({
  entry,
  view,
  working,
  upload,
  changeActions,
  setWithdrawId,
  onUnlock,
}: {
  entry: Entry;
  view: View;
  working: boolean;
  upload: (entryId: string, typeKey: string, file: File) => Promise<void>;
  changeActions: PortalChangeActions;
  setWithdrawId: (id: string) => void;
  onUnlock: () => void;
}) {
  const { locale } = usePortalLocale();
  const [healthRevision, setHealthRevision] = useState(0);
  const t = portalTranslations[locale];
  return (
    <section
      className="driver-portal-panel"
      id={`entry-${entry.id}`}

      aria-labelledby={`entry-title-${entry.id}`}
    >
      <p className="driver-portal-eyebrow">{t.entry}</p>
      <div className="driver-portal-entry-heading">
        <h2 id={`entry-title-${entry.id}`}>{entry.driverName}</h2>
        <span className="driver-portal-status">
          {(locale === 'de' && entry.statusLabelDe) ||
            t.status[entry.statusCategory as keyof typeof t.status] ||
            t.status.pending}
        </span>
      </div>
      <p>
        {entry.className} · {entry.vehicle}
      </p>
      <p>
        <strong>{t.number}</strong> {entry.startNumber ?? t.unassigned}
      </p>
      {entry.statusCategory === 'waitlisted' && (
        <p>
          <strong>
            {t.waitlist} ({entry.className}):
          </strong>{' '}
          {entry.waitlistPosition != null
            ? `${t.position} ${entry.waitlistPosition}`
            : t.positionUnknown}
        </p>
      )}
      {entry.statusCategory === 'waitlisted' && (
        <DriverPortalWaitlistOffer entryId={entry.id} />
      )}
      {entry.notes.length > 0 && (
        <section aria-label={t.notes}>
          <h3>{t.notes}</h3>
          <ul className="driver-portal-messages">
            {entry.notes.map((note) => (
              <li key={note.id}>
                <p>{note.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <h3>{t.documents}</h3>
      {entry.documents.length > 0 && <p>{t.uploadFormats}</p>}
      {entry.documents.length ? (
        <ul className="driver-portal-docs">
          {entry.documents.map((doc) => (
            <li key={doc.key}>
              <div>
                <strong>{doc.name}</strong>
                {doc.hint && <p>{doc.hint}</p>}
                {doc.fileName && <small>{doc.fileName}</small>}
                <span>
                  {doc.status === 'missing'
                    ? t.missing
                    : doc.status === 'rejected'
                      ? `${t.rejected}${doc.rejectionReason ? `: ${doc.rejectionReason}` : ''}`
                      : doc.status === 'reviewed'
                        ? t.reviewed
                        : t.uploaded}
                </span>
              </div>
              {!['withdrawn', 'rejected'].includes(entry.statusCategory) &&
                view.eventStatus !== 'archived' && (
                  <FileUpload
                    label={
                      doc.status === 'missing' || doc.status === 'rejected'
                        ? t.upload
                        : t.replace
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
        <p>{t.noDocuments}</p>
      )}
      {view.eventStatus !== 'archived' && (
        <details className="driver-portal-edit">
          <summary>{t.edit}</summary>
          <DriverPortalChanges
            entry={entry}
            view={view}
            working={working}
            actions={changeActions}
            onUnlock={onUnlock}
            healthRevision={healthRevision}
            showHealthDelete={false}
          />
        </details>
      )}
      <DriverPortalHealthDelete
        entry={entry}
        view={view}
        working={working}
        actions={changeActions}
        onDeleted={() => setHealthRevision((revision) => revision + 1)}
      />
      {entry.statusCategory !== 'withdrawn' &&
        view.eventStatus !== 'archived' && (
          <Button variant="text" onClick={() => setWithdrawId(entry.id)}>
            {t.withdraw}
          </Button>
        )}
    </section>
  );
}
