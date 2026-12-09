import { useSessionPermission } from '../shell/SessionPermissions.js';
import { loadEntryChangeTasks } from './workbasketEntryChanges.js';
import './workbasket.css';
import { useCallback, useEffect, useState } from 'react';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppEmptyState,
  AppSection,
} from '@nennbox/ui';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import {
  groupTasks,
  loadWorkbasket,
  type TaskListFilter,
  type WorkbasketTask,
} from './workbasketModel.js';
import { WorkbasketGroup } from './WorkbasketGroup.js';

export function WorkbasketOverview({
  eventId,
  onOpenEntry,
  onOpenClass,
  onOpenList,
}: {
  eventId: string;
  onOpenEntry: (id: string) => void | Promise<void>;
  onOpenClass: (classId: string) => void;
  /** Opens the entry list with the filter that belongs to a group of tasks. */
  onOpenList?: (filters: TaskListFilter) => void;
}) {
  const canReadEntries = useSessionPermission('entry:read');
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [basket, changes] = await Promise.all([
        loadWorkbasket(eventId, signal),
        canReadEntries
          ? loadEntryChangeTasks(eventId, signal)
          : Promise.resolve([]),
      ]);
      const counts: Record<string, number> = {
        ...basket.counts,
        entryChanges: changes.length,
      };
      return {
        ...basket,
        tasks: [...basket.tasks, ...changes],
        counts,
      };
    },
    [eventId, canReadEntries],
  );
  const { state, reload } = useRemoteResource(load);
  useEffect(() => {
    window.addEventListener('nennbox:entries-changed', reload);
    return () => window.removeEventListener('nennbox:entries-changed', reload);
  }, [reload]);
  const [openError, setOpenError] = useState('');
  const [opening, setOpening] = useState(false);
  async function openTask(task: WorkbasketTask, entryId = task.entryId) {
    setOpenError('');
    setOpening(true);
    try {
      if (entryId) await onOpenEntry(entryId);
      else onOpenClass(task.classId);
    } catch {
      setOpenError(
        'Die Nennung konnte nicht geöffnet werden. Bitte erneut versuchen.',
      );
    } finally {
      setOpening(false);
    }
  }
  const data = state.status === 'ready' ? state.data : null;
  const groups = groupTasks(data?.tasks ?? []);
  return (
    <AppSection
      title="Heute zu tun"
      description="Eine Liste für alles, was auf dich wartet. Keine Regel verändert Daten ohne deine Bestätigung."
    >
      {openError && <AppNotice tone="error">{openError}</AppNotice>}
      {state.status === 'loading' ? (
        <LoadingNotice subject="Der Arbeitskorb" />
      ) : state.status === 'error' ? (
        <RemoteError
          appDesign
          subject="Der Arbeitskorb"
          kind={state.kind}
          onRetry={reload}
        />
      ) : (
        data && (
          <>
            {groups.length === 0 ? (
              <AppEmptyState
                title="Alles erledigt"
                description="Für diese Veranstaltung gibt es gerade nichts zu tun. Neue Aufgaben erscheinen hier, sobald sie anstehen."
              />
            ) : (
              <div className="nb-workbasket-groups">
                {groups.map((group) => (
                  <WorkbasketGroup
                    key={group.kind.key}
                    eventId={eventId}
                    group={group}
                    disabled={opening}
                    onOpen={(task, entryId) => void openTask(task, entryId)}
                    onOpenList={onOpenList}
                    onDone={reload}
                  />
                ))}
              </div>
            )}
            <AppActions>
              <AppButton tone="ghost" onClick={reload}>
                Arbeitskorb aktualisieren
              </AppButton>
            </AppActions>
          </>
        )
      )}
    </AppSection>
  );
}
