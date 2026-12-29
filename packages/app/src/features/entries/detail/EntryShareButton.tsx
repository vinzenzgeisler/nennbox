import { useState } from 'react';
import { AppButton, Toast } from '@nennbox/ui';
import { buildAdminRoute, readAdminRoute } from '../../shell/adminRoute.js';
import { detectAuthLocale } from '../../signin/signin-copy.js';
export function EntryShareButton({ entryId }: { entryId: string }) {
  const [notice, setNotice] = useState('');
  const route = readAdminRoute();
  const en = detectAuthLocale() === 'en';
  if (!route) return null;
  const share = async () => {
    const url = new URL(
      buildAdminRoute({ eventSlug: route.eventSlug, view: 'entries', entryId }),
      window.location.origin,
    ).href;
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice(en ? 'Link copied' : 'Link kopiert');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(
        en
          ? 'Link could not be shared. Copy the address from your browser.'
          : 'Link konnte nicht geteilt werden. Bitte die Adresse im Browser kopieren.',
      );
    }
  };
  return (
    <>
      <AppButton tone="secondary" onClick={() => void share()}>
        {en ? 'Share link' : 'Link teilen'}
      </AppButton>
      {notice && (
        <Toast
          dismissLabel={en ? 'Dismiss' : 'Schließen'}
          onDismiss={() => setNotice('')}
        >
          {notice}
        </Toast>
      )}
    </>
  );
}
