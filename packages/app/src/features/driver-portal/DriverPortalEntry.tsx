import { useState } from 'react';
import { DriverPortalWaitlistOffer } from './DriverPortalWaitlistOffer.js';
import {
  Button,
  FileUpload,
  ParticipantCard,
  ParticipantRecord,
  Disclosure,
} from '@nennbox/ui';
import type { Entry, View, PortalChangeActions } from './driverPortalTypes.js';
import { DriverPortalHealthDelete } from './DriverPortalHealthDelete.js';
import { DriverPortalChanges } from './DriverPortalChanges.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import { displayChangeValue, isHealthField } from './portalChangeFields.js';
import type { ChangeRightKey } from '@nennbox/contracts';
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
  const { locale, t: detail } = usePortalLocale();
  const [healthRevision, setHealthRevision] = useState(0);
  const t = portalTranslations[locale];
  return (
    <ParticipantCard>
      <section
        id={`entry-${entry.id}`}

        aria-labelledby={`entry-title-${entry.id}`}
      >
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
            <div>
              {entry.notes.map((note) => (
                <ParticipantRecord key={note.id} title={note.body} />
              ))}
            </div>
          </section>
        )}
        <h3>{t.documents}</h3>
        {entry.documents.length > 0 && <p>{t.uploadFormats}</p>}
        {entry.documents.length ? (
          <div>
            {entry.documents.map((doc) => (
              <ParticipantRecord key={doc.key} title={doc.name}>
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
              </ParticipantRecord>
            ))}
          </div>
        ) : (
          <p>{t.noDocuments}</p>
        )}
        <Disclosure label={t.data}>
          <dl>
            {Object.entries(entry.values ?? {})
              .filter(
                ([key]) =>
                  !isHealthField(key as ChangeRightKey) ||
                  view.healthConsent === true,
              )
              .map(([key, value]) => (
                <div key={key}>
                  <dt>{detail.fieldLabels[key as ChangeRightKey]}</dt>
                  <dd>{displayChangeValue(value)}</dd>
                </div>
              ))}
          </dl>
        </Disclosure>
        {view.eventStatus !== 'archived' && (
          <div className="driver-portal-edit">
            <DriverPortalChanges
              entry={entry}
              view={view}
              working={working}
              actions={changeActions}
              onUnlock={onUnlock}
              healthRevision={healthRevision}
              showHealthDelete={false}
              showRequests={false}
            />
          </div>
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
    </ParticipantCard>
  );
}
