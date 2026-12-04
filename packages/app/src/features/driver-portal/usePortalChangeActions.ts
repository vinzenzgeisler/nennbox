import { usePortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';
import type { NoticeTone, PortalChangeActions } from './driverPortalTypes.js';

export function usePortalChangeActions({
  refresh,
  setWorking,
  setNotice,
}: {
  refresh: () => Promise<void>;
  setWorking: (value: boolean) => void;
  setNotice: (value: string, tone?: NoticeTone) => void;
}): PortalChangeActions {
  const { t } = usePortalLocale();
  const changeAction = async (
    entryId: string,
    path: string,
    method: string,
    message: string,
  ) => {
    setWorking(true);
    setNotice('');
    try {
      await json(`${portalUrl}/entries/${entryId}/${path}`, method);
      await refresh();
      setNotice(message);
      return true;
    } catch {
      setNotice(t.actionError, 'error');
      return false;
    } finally {
      setWorking(false);
    }
  };
  return {
    save: async (entryId, changes) => {
      setWorking(true);
      setNotice('');
      try {
        const result = await json(`${portalUrl}/entries/${entryId}`, 'PATCH', {
          changes,
        });
        await refresh();
        setNotice(
          result.requested?.length ? t.changesRequested : t.detailsSaved,
        );
        return true;
      } catch {
        setNotice(t.saveError, 'error');
        return false;
      } finally {
        setWorking(false);
      }
    },
    withdraw: async (entryId, changeId) => {
      await changeAction(
        entryId,
        `changes/${changeId}/withdraw`,
        'POST',
        t.requestWithdrawn,
      );
    },
    deleteHealth: (entryId) =>
      changeAction(entryId, 'health-data', 'DELETE', t.healthDeleted),
  };
}
