import { useState } from 'react';
import { DriverPortalWaitlistOffer } from './DriverPortalWaitlistOffer.js';
import {
  Button,
  ImageLightbox,
  AppStatusPill,
  ParticipantCard,
  ParticipantRecord,
  Disclosure,
  Stack,
  SplitPane,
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
  changeActions,
  setWithdrawId,
  onUnlock,
}: {
  entry: Entry;
  view: View;
  working: boolean;
  upload?: (entryId: string, typeKey: string, file: File) => Promise<void>;
  changeActions: PortalChangeActions;
  setWithdrawId: (id: string) => void;
  onUnlock: () => void;
}) {
  const { locale, t: detail } = usePortalLocale();
  const [healthRevision, setHealthRevision] = useState(0);
  const t = portalTranslations[locale];
  return (
    <Stack gap={6}>
      <ParticipantCard>
        <section
          id={`entry-${entry.id}`}

          aria-labelledby={`entry-title-${entry.id}`}
        >
          <div className="driver-portal-entry-heading">
            <h2 id={`entry-title-${entry.id}`}>{entry.driverName}</h2>
            <AppStatusPill
              status={
                entry.statusCategory === 'accepted'
                  ? 'zu'
                  : entry.statusCategory === 'rejected' ||
                      entry.statusCategory === 'withdrawn'
                    ? 'neg'
                    : 'offen'
              }
            >
              {(locale === 'de' && entry.statusLabelDe) ||
                t.status[entry.statusCategory as keyof typeof t.status] ||
                t.status.pending}
            </AppStatusPill>
          </div>
          <p>
            {entry.className} · {entry.vehicle}
          </p>
          {entry.vehicleImageUrl && (
            <ImageLightbox
              src={entry.vehicleImageUrl}
              alt={entry.vehicle}
              locale={locale}
            />
          )}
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
        </section>
      </ParticipantCard>
      {view.eventStatus !== 'archived' && (
        <SplitPane
          main={
            <ParticipantCard>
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
            </ParticipantCard>
          }
          aside={
            <ParticipantCard
              title={locale === 'de' ? 'Gut zu wissen' : 'Good to know'}
            >
              <h3>
                {locale === 'de'
                  ? 'Was wird sofort geändert?'
                  : 'What changes immediately?'}
              </h3>
              <p>{detail.correctionDescription}</p>
              <h3>
                {locale === 'de'
                  ? 'Was passiert danach?'
                  : 'What happens next?'}
              </h3>
              <p>
                {locale === 'de'
                  ? 'Den Stand deiner Anträge und die Entscheidung des Nennbüros findest du bei deinen Änderungsanträgen.'
                  : 'Find the status of your requests and the entry office’s decision in your change requests.'}
              </p>
              <a href="#portal-requests">{detail.changeRequests} →</a>
            </ParticipantCard>
          }
        />
      )}
      <ParticipantCard>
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
      </ParticipantCard>
    </Stack>
  );
}
