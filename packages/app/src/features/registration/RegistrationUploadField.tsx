import { RegistrationPreviewContext } from './RegistrationPreviewContext.js';
import { useState, useContext } from 'react';
import { Field } from '../../shared/registration-fields/index.js';
export function RegistrationUploadField({
  label,
  required,
  retained,
  uploadedName,
  locale,
  upload,
}: {
  label: string;
  required: boolean;
  retained: boolean;
  uploadedName?: string;
  locale: 'de' | 'en';
  upload: (file: File) => Promise<void>;
}) {
  const preview = useContext(RegistrationPreviewContext);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const de = locale === 'de';
  return (
    <div>
      <Field
        label={label}
        labelRequired={required}
        type="file"
        disabled={preview}
        accept="image/png,image/jpeg,image/webp"
        required={required && !retained}
        hint={
          de
            ? 'PNG, JPEG oder WebP · maximal 6 MB'
            : 'PNG, JPEG or WebP · up to 6 MB'
        }
        {...(error || busy
          ? {
              error:
                error ||
                (de
                  ? 'Bitte warte, bis die Datei hochgeladen wurde.'
                  : 'Please wait until the upload finishes.'),
            }
          : {})}
        onChange={(event) => {
          if (preview) return;
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          // A failed upload must allow selecting the same file again.
          event.currentTarget.value = '';
          setError('');
          if (!file.size || file.size > 6_000_000) {
            setError(
              de
                ? 'Bitte wähle eine Datei bis 6 MB.'
                : 'Please choose a file up to 6 MB.',
            );
            return;
          }
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
            setError(
              de
                ? 'Bitte wähle PNG, JPEG oder WebP.'
                : 'Please choose PNG, JPEG or WebP.',
            );
            return;
          }
          setBusy(true);
          void upload(file)
            .catch(() =>
              setError(
                de
                  ? 'Die Datei konnte nicht hochgeladen werden. Bitte wähle sie erneut.'
                  : 'The file could not be uploaded. Please select it again.',
              ),
            )
            .finally(() => setBusy(false));
        }}
      />
      {busy && (
        <small role="status">
          {de ? 'Datei wird hochgeladen …' : 'Uploading file …'}
        </small>
      )}
      {retained && !busy && !error && (
        <small role="status">
          {uploadedName
            ? uploadedName + (de ? ' · hochgeladen' : ' · uploaded')
            : de
              ? 'Datei für Fortsetzung gespeichert'
              : 'File retained for continuation'}
        </small>
      )}
    </div>
  );
}
