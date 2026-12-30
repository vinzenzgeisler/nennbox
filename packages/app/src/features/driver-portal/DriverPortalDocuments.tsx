import { useState } from 'react';
import {
  ParticipantCard,
  ImageLightbox,
  ParticipantHeading,
  ParticipantDocumentCard,
  ParticipantDocumentGrid,
  RegistrationUpload,
  Stack,
} from '@nennbox/ui';
import type { View } from './driverPortalTypes.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';

type Upload = (
  entryId: string,
  typeKey: string,
  file: File,
) => Promise<boolean | void>;

/** Document status, filenames and rejection reasons are the scoped server projection. */
export function DriverPortalDocuments({
  view,
  working,
  upload,
}: {
  view: View;
  working: boolean;
  upload: Upload;
}) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const t = portalTranslations[locale];
  const [uploading, setUploading] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const select = async (entryId: string, key: string, file: File) => {
    const id = entryId + ':' + key;
    setUploading(id);
    setErrors((previous) => ({ ...previous, [id]: '' }));
    try {
      const saved = await upload(entryId, key, file);
      if (saved === false)
        setErrors((previous) => ({ ...previous, [id]: t.uploadError }));
    } catch {
      setErrors((previous) => ({ ...previous, [id]: t.uploadError }));
    } finally {
      setUploading(null);
    }
  };
  return (
    <Stack gap={6}>
      <ParticipantHeading
        eyebrow={view.eventName}
        title={de ? 'Deine Unterlagen' : 'Your documents'}
        description={
          de
            ? 'Lade fehlende Nachweise hoch. Den Prüfstatus findest du direkt bei der Unterlage.'
            : 'Upload missing evidence. The review status is shown with each document.'
        }
      />
      {view.entries.length === 0 && (
        <ParticipantCard title={t.noDocuments}>
          <p>
            {de
              ? 'Über diesen Zugang sind keine Unterlagen verfügbar.'
              : 'No documents are available through this access.'}
          </p>
        </ParticipantCard>
      )}
      {view.entries.map((entry) => (
        <ParticipantDocumentGrid key={entry.id}>
          {entry.vehicleImageUrl && (
            <ImageLightbox
              src={entry.vehicleImageUrl}
              alt={entry.vehicle}
              locale={locale}
            />
          )}
          {entry.documents.length === 0 ? (
            <ParticipantCard title={entry.vehicle + ' · ' + entry.className}>
              <p>{t.noDocuments}</p>
            </ParticipantCard>
          ) : (
            entry.documents.map((doc) => {
              const id = entry.id + ':' + doc.key;
              const status =
                doc.status === 'missing'
                  ? de
                    ? 'Benötigt'
                    : 'Needed'
                  : doc.status === 'rejected'
                    ? t.rejected
                    : doc.status === 'reviewed'
                      ? t.reviewed
                      : de
                        ? 'Eingegangen'
                        : 'Received';
              const writable =
                !['withdrawn', 'rejected'].includes(entry.statusCategory) &&
                view.eventStatus !== 'archived';
              const error =
                errors[id] ||
                (doc.status === 'rejected' ? doc.rejectionReason : undefined) ||
                undefined;
              return (
                <ParticipantDocumentCard
                  key={doc.key}
                  title={doc.name}
                  context={entry.vehicle + ' · ' + entry.className}
                  status={
                    doc.status === 'missing' ||
                    doc.status === 'rejected' ||
                    doc.status === 'reviewed'
                      ? doc.status
                      : 'uploaded'
                  }
                  statusLabel={status}
                >
                  <p>
                    {doc.required
                      ? de
                        ? 'Erforderlich'
                        : 'Required'
                      : de
                        ? 'Freiwillig'
                        : 'Optional'}
                  </p>
                  {doc.hint && <p>{doc.hint}</p>}
                  {doc.status === 'uploaded' && (
                    <p>
                      {de
                        ? 'Das Nennbüro prüft deine Unterlage. Du musst nichts weiter tun.'
                        : 'The entry office is reviewing your document. No further action is needed.'}
                    </p>
                  )}
                  {doc.fileName && <p>{doc.fileName}</p>}
                  {doc.uploadedAt && (
                    <p>
                      <time dateTime={doc.uploadedAt}>
                        {new Intl.DateTimeFormat(locale).format(
                          new Date(doc.uploadedAt),
                        )}
                      </time>
                    </p>
                  )}
                  {doc.validUntil && (
                    <p>
                      {de ? 'Gültig bis' : 'Valid until'} {doc.validUntil}
                    </p>
                  )}
                  {writable ? (
                    <RegistrationUpload
                      label={doc.name}
                      labelHidden
                      required={doc.required}
                      state={
                        uploading === id
                          ? 'uploading'
                          : error
                            ? 'error'
                            : 'empty'
                      }
                      detail={t.uploadFormats}
                      error={error}
                      disabled={working}
                      accept="application/pdf,image/jpeg,image/png"
                      labels={{
                        choose: doc.status === 'missing' ? t.upload : t.replace,
                        replace: t.replace,
                        camera: de ? 'Foto aufnehmen' : 'Take a photo',
                        required: de ? 'Erforderlich' : 'Required',
                        optional: de ? 'Freiwillig' : 'Optional',
                        uploading: de ? 'wird hochgeladen' : 'uploading',
                      }}
                      onSelect={(file) => void select(entry.id, doc.key, file)}
                    />
                  ) : (
                    error && <p role="status">{error}</p>
                  )}
                </ParticipantDocumentCard>
              );
            })
          )}
        </ParticipantDocumentGrid>
      ))}
    </Stack>
  );
}
