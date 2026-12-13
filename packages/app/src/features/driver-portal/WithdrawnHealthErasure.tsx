import { usePortalLocale } from './PortalLocale.js';
import { useState } from 'react';
import { Banner, Button } from '@nennbox/ui';
import { HttpError, json, portalUrl } from './useDriverPortalAccess.js';

/** The closed portal retains only an expiring, group-scoped erasure credential. */
export function WithdrawnHealthErasure({ entryId }: { entryId: string }) {
  const { t } = usePortalLocale();
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const [deleted, setDeleted] = useState(false);
  const erase = async () => {
    setWorking(true);
    try {
      await json(`${portalUrl}/entries/${entryId}/health-data`, 'DELETE');
      setDeleted(true);
      setNotice(t.healthDeleted);
    } catch (error) {
      setNotice(
        error instanceof HttpError && error.status === 429
          ? t.healthDeleteRateLimited
          : error instanceof HttpError && error.status === 503
            ? t.healthDeleteUnavailable
            : t.healthDeleteError,
      );
    } finally {
      setWorking(false);
    }
  };
  return (
    <Banner tone="info" title={t.entryWithdrawn}>
      {t.closedPortal}
      {!deleted && (
        <Button disabled={working} onClick={() => void erase()}>
          {t.deleteHealth}
        </Button>
      )}
      {notice && <p role="status">{notice}</p>}
    </Banner>
  );
}
