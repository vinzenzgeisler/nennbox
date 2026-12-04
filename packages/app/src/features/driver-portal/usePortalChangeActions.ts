import { json, portalUrl } from './useDriverPortalAccess.js';
import type { PortalChangeActions } from './driverPortalTypes.js';

export function usePortalChangeActions({
  refresh,
  setWorking,
  setNotice,
}: {
  refresh: () => Promise<void>;
  setWorking: (value: boolean) => void;
  setNotice: (value: string) => void;
}): PortalChangeActions {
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
      setNotice(
        'Die Aktion konnte nicht abgeschlossen werden. Bitte lade den aktuellen Stand erneut.',
      );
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
          result.requested?.length
            ? 'Deine Änderungen wurden eingereicht. Frei änderbare Angaben sind gespeichert; Freigaben prüft das Nennbüro. Bis dahin gilt der bisherige Wert.'
            : 'Deine Angaben wurden gespeichert.',
        );
        return true;
      } catch {
        setNotice(
          'Deine Angaben konnten nicht gespeichert werden. Bitte prüfe die Eingaben und die Änderungsrechte.',
        );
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
        'Der Änderungsantrag wurde zurückgenommen.',
      );
    },
    deleteHealth: (entryId) =>
      changeAction(
        entryId,
        'health-data',
        'DELETE',
        'Deine Gesundheitsdaten wurden gelöscht.',
      ),
  };
}
