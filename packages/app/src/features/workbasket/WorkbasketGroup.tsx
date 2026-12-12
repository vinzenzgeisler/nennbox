import { useState } from 'react';
import { AppActions, AppButton, useCompactTouch } from '@nennbox/ui';
import {
  TASKS_PER_GROUP,
  type TaskGroup,
  type TaskListFilter,
  type WorkbasketTask,
} from './workbasketModel.js';
import { compactTasks } from './compactTasks.js';
import { WorkbasketBulkActions } from './WorkbasketBulkActions.js';
import { WorkbasketTaskRow } from './WorkbasketTaskRow.js';

/** One kind of work: a few rows, the rest on demand, and the confirmed bulk action that belongs to it. */
export function WorkbasketGroup({
  eventId,
  group,
  disabled,
  onOpen,
  onOpenList,
  onDone,
}: {
  eventId: string;
  group: TaskGroup;
  disabled: boolean;
  onOpen: (task: WorkbasketTask, entryId?: string) => void;
  onOpenList?: ((filters: TaskListFilter) => void) | undefined;
  onDone: () => void;
}) {
  const compact = useCompactTouch();
  const { kind } = group;
  const tasks = compact ? compactTasks(group.tasks) : group.tasks;
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, TASKS_PER_GROUP);
  const bulkEntryIds = kind.bulkRule
    ? [
        ...new Set(
          tasks
            .filter((task) => task.ruleId === kind.bulkRule && task.entryId)
            .map((task) => task.entryId!),
        ),
      ]
    : [];
  const listFilter = kind.listFilter;
  return (
    <section aria-label={kind.title}>
      <h3 className="nb-workbasket-group-heading">
        {kind.title}
        {!compact && ` (${tasks.length})`}
      </h3>
      <ul
        className={
          compact ? 'nb-mgroup nb-workbasket-list' : 'nb-workbasket-list'
        }
      >
        {shown.map((task, index) => (
          <WorkbasketTaskRow
            key={`${task.ruleId}-${task.entryId ?? task.classId}-${index}`}
            task={task}
            disabled={disabled}
            onOpen={(entryId) => onOpen(task, entryId)}
          />
        ))}
      </ul>
      <AppActions>
        {tasks.length > TASKS_PER_GROUP && (
          <AppButton
            tone="ghost"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? 'Weniger anzeigen' : `Alle ${tasks.length} anzeigen`}
          </AppButton>
        )}
        {listFilter && onOpenList && (
          <AppButton tone="ghost" onClick={() => onOpenList(listFilter)}>
            In der Nennungsliste öffnen
          </AppButton>
        )}
        {kind.bulkRule && (
          <div className="nb-workbasket-bulk-action">
            <WorkbasketBulkActions
              eventId={eventId}
              ruleId={kind.bulkRule}
              entryIds={bulkEntryIds}
              onDone={onDone}
            />
          </div>
        )}
      </AppActions>
    </section>
  );
}
