import { useState } from 'react';
import { Button } from '@nennbox/ui';
import { usePortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';

type Offer = { entryId: string; deadline: string; expired?: boolean };

/** Read-only offer information: acceptance remains with the existing office workflow. */
export function DriverPortalWaitlistOffer({ entryId }: { entryId: string }) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const [offer, setOffer] = useState<Offer | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const data = (await json(`${portalUrl}/waitlist-offers`)) as {
        offers: Offer[];
      };
      const found = data.offers.find((row) => row.entryId === entryId);
      setOffer(
        found
          ? {
              ...found,
              expired: new Date(found.deadline).getTime() <= Date.now(),
            }
          : null,
      );
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <section aria-label={de ? 'Nachrück-Angebot' : 'Waitlist offer'}>
      <Button variant="text" disabled={loading} onClick={() => void load()}>
        {loading
          ? de
            ? 'Wird geladen …'
            : 'Loading …'
          : de
            ? 'Nachrück-Angebot prüfen'
            : 'Check waitlist offer'}
      </Button>
      {failed && (
        <p role="alert">
          {de
            ? 'Angebot konnte nicht geladen werden. Bitte erneut versuchen.'
            : 'Could not load the offer. Please try again.'}
        </p>
      )}
      {offer === null && (
        <p>
          {de
            ? 'Derzeit liegt kein Nachrück-Angebot vor.'
            : 'There is currently no waitlist offer.'}
        </p>
      )}
      {offer && (
        <>
          <h3>{de ? 'Nachrück-Angebot' : 'Waitlist offer'}</h3>
          <p>
            {de ? 'Angebotsfrist: ' : 'Offer deadline: '}
            <time dateTime={offer.deadline}>
              {new Intl.DateTimeFormat(locale, {
                dateStyle: 'long',
                timeStyle: 'short',
              }).format(new Date(offer.deadline))}
            </time>
          </p>
          <p>
            {offer.expired
              ? de
                ? 'Die Angebotsfrist ist abgelaufen. Bitte kontaktiere das Nennbüro.'
                : 'The offer deadline has passed. Please contact the registration office.'
              : de
                ? 'Bitte kontaktiere das Nennbüro zur Bestätigung. Online kann das Angebot derzeit nicht angenommen werden.'
                : 'Please contact the registration office to confirm. This offer cannot currently be accepted online.'}
          </p>
        </>
      )}
    </section>
  );
}
