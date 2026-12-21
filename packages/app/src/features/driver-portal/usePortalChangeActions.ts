import type { DistinctParticipantViolation } from '@nennbox/contracts';
import { usePortalLocale } from './PortalLocale.js';
import { HttpError, json, portalUrl } from './useDriverPortalAccess.js';
import type { NoticeTone, PortalChangeActions } from './driverPortalTypes.js';

export function usePortalChangeActions({
  refresh,
  setWorking,
  setNotice,
  onStepUpRequired,
}: {
  refresh: () => Promise<void>;
  setWorking: (value: boolean) => void;
  setNotice: (value: string, tone?: NoticeTone) => void;
  onStepUpRequired: () => void;
}): PortalChangeActions {
  const { t } = usePortalLocale();
  // The server answers 403 when a protected field needs a fresh step-up code.
  const isStepUpRequired = (error: unknown) =>
    error instanceof HttpError && error.status === 403;
  const needStepUp = () => {
    setNotice(t.stepUpNeeded, 'error');
    onStepUpRequired();
    return false;
  };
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
    } catch (error) {
      if (isStepUpRequired(error)) return needStepUp();
      setNotice(
        path === 'health-data'
          ? error instanceof HttpError && error.status === 429
            ? t.healthDeleteRateLimited
            : error instanceof HttpError && error.status === 503
              ? t.healthDeleteUnavailable
              : t.healthDeleteError
          : t.actionError,
        'error',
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
          result.requested?.length ? t.changesRequested : t.detailsSaved,
        );
        return true;
      } catch (error) {
        if (isStepUpRequired(error)) return needStepUp();
        if (
          error instanceof HttpError &&
          error.status === 422 &&
          error.body &&
          typeof error.body === 'object' &&
          'error' in error.body &&
          error.body.error === 'distinct_participants' &&
          'violations' in error.body &&
          Array.isArray(error.body.violations)
        ) {
          const violations = error.body.violations.filter(
            (code): code is DistinctParticipantViolation =>
              [
                'passengerMatchesDriver',
                'passengerMatchesEmergencyContact',
                'emergencyContactMatchesDriver',
                'emergencyPhoneMatchesDriver',
              ].includes(code),
          );
          if (violations.length) return { violations };
        }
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
