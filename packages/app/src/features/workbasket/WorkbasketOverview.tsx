import { useSessionPermission } from '../shell/SessionPermissions.js';
import { loadEntryChangeTasks } from './workbasketEntryChanges.js';
import './workbasket.css';
import {
  Fragment,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  DetailActionBar,
  useCompactTouch,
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
import { compactTasks } from './compactTasks.js';
import { WorkbasketGroup } from './WorkbasketGroup.js';

export function WorkbasketOverview({
  eventId,
  onOpenEntry,
  onOpenClass,
  onOpenList,
  followups,
  followupsPending = false,
}: {
  followups?: ReactNode;
  /** Keeps the loading notice until the follow-ups are there too, so nothing is inserted above. */
  followupsPending?: boolean;
  eventId: string;
  onOpenEntry: (id: string) => void | Promise<void>;
  onOpenClass: (classId: string) => void;
  /** Opens the entry list with the filter that belongs to a group of tasks. */
  onOpenList?: (filters: TaskListFilter) => void;
}) {
  const compact = useCompactTouch();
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
  const data =
    state.status === 'ready' && !followupsPending ? state.data : null;
  const groups = groupTasks(data?.tasks ?? []);
  const review = compactTasks(
    groups.find((group) => group.kind.key === 'review')?.tasks ?? [],
  );
  const nextReview =
    compact && review.length === 1 && review[0]?.ruleId.startsWith('duplicate')
      ? review[0]
      : null;
  return (
    <AppSection
      title="Heute zu tun"
      hideTitle={compact}
      {...(!compact
        ? {
            description:
              'Eine Liste für alles, was auf dich wartet. Keine Regel verändert Daten ohne deine Bestätigung.',
          }
        : {})}
    >
      {nextReview && (
        <DetailActionBar label="Nächste Prüfung">
          <AppButton
            tone="primary"
            disabled={opening}
            onClick={() => void openTask(nextReview)}
          >
            Doppelnennung prüfen
          </AppButton>
        </DetailActionBar>
      )}
      {openError && <AppNotice tone="error">{openError}</AppNotice>}
      {state.status === 'loading' ||
      (state.status === 'ready' && followupsPending) ? (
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
            {groups.length === 0 && compact && followups}
            {groups.length === 0 ? (
              <AppEmptyState
                title="Alles erledigt"
                description={
                  compact
                    ? ''
                    : 'Für diese Veranstaltung gibt es gerade nichts zu tun. Neue Aufgaben erscheinen hier, sobald sie anstehen.'
                }
              />
            ) : (
              <div className="nb-workbasket-groups">
                {compact &&
                  !groups.some((group) => group.kind.key === 'review') &&
                  followups}
                {groups.map((group) => (
                  <Fragment key={group.kind.key}>
                    <WorkbasketGroup
                      eventId={eventId}
                      group={group}
                      disabled={opening}
                      onOpen={(task, entryId) => void openTask(task, entryId)}
                      onOpenList={onOpenList}
                      onDone={reload}
                    />
                    {compact && group.kind.key === 'review' && followups}
                  </Fragment>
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
