import { useState } from 'react';
import { Banner, Button } from '@nennbox/ui';
import { json, portalUrl } from './useDriverPortalAccess.js';

/** The closed portal retains only an expiring, group-scoped erasure credential. */
export function WithdrawnHealthErasure({ entryId }: { entryId: string }) {
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const [deleted, setDeleted] = useState(false);
  const erase = async () => {
    setWorking(true);
    try {
      await json(`${portalUrl}/entries/${entryId}/health-data`, 'DELETE');
      setDeleted(true);
      setNotice('Deine Gesundheitsdaten wurden gelöscht.');
    } catch {
      setNotice(
        'Die Gesundheitsdaten konnten nicht gelöscht werden. Bitte versuche es erneut oder wende dich an das Nennbüro.',
      );
    } finally {
      setWorking(false);
    }
  };
  return (
    <Banner tone="info" title="Nennung zurückgezogen">
      Der Zugang zur Nennung ist geschlossen. Du kannst deine Gesundheitsdaten
      während der laufenden Sitzung noch löschen.
      {!deleted && (
        <Button disabled={working} onClick={() => void erase()}>
          Gesundheitsdaten löschen
        </Button>
      )}
      {notice && <p role="status">{notice}</p>}
    </Banner>
  );
}
