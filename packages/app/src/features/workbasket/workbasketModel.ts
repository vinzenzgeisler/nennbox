import { z } from 'zod';
import { apiRequest } from '../remote/apiRequest.js';

export const ruleLabels: Record<string, string> = {
  entryChanges: 'Änderungsanfragen',
  ready: 'Bereit zum Zulassen',
  missingDocuments: 'Fehlende Unterlagen',
  paymentOpen: 'Zahlung offen',
  displacement: 'Hubraum prüfen',
  year: 'Baujahr prüfen',
  expiredLicense: 'Lizenz abgelaufen',
  expiredDocument: 'Dokument abgelaufen',
  minorGuardian: 'Erziehungsberechtigte fehlen',
  duplicateStartNumber: 'Startnummer doppelt',
  duplicatePerson: 'Person mehrfach genannt',
  duplicateVehicle: 'Fahrzeug mehrfach genannt',
  capacityNear: 'Klasse fast voll',
  waitlistPromotion: 'Warteliste nachrücken',
};
const EntryDisplaySchema = z.object({
  id: z.string(),
  name: z.string(),
  startNumber: z.string().nullable(),
  organizationCode: z.string().nullable(),
  className: z.string(),
  createdAt: z.string(),
});
const TaskSchema = z.object({
  ruleId: z.string(),
  entryId: z.string().nullable(),
  classId: z.string(),
  reason: z.string(),
  fields: z.array(z.string()),
  severity: z.enum(['warning', 'task']),
  entry: EntryDisplaySchema.nullable().optional(),
  className: z.string().optional(),
  ageDays: z.number().nullable().optional(),
  detail: z.object({ de: z.string(), en: z.string() }).optional(),
  relatedEntries: z
    .array(EntryDisplaySchema.extend({ fields: z.array(z.string()) }))
    .optional(),
});
export const WorkbasketSchema = z.object({
  tasks: z.array(TaskSchema),
  counts: z.record(z.string(), z.number()),
  generation: z.number(),
});
export type WorkbasketTask = z.infer<typeof TaskSchema>;
export function loadWorkbasket(eventId: string, signal?: AbortSignal) {
  return apiRequest(
    `/admin/events/${encodeURIComponent(eventId)}/workbasket`,
    WorkbasketSchema,
    signal ? { signal } : {},
  );
}
/** Presentation priority only; no business eligibility is inferred here. */
export function prioritizedTasks(tasks: WorkbasketTask[]) {
  const rank = (task: WorkbasketTask) =>
    task.severity === 'warning' ? 0 : task.ruleId === 'ready' ? 2 : 1;
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => rank(a.task) - rank(b.task) || a.index - b.index)
    .map(({ task }) => task);
}

export const TASKS_PER_GROUP = 5;

/** Filters the list jump of a task group uses; only filters the entry list really offers. */
export type TaskListFilter =
  | { missingDocuments: 'true' }
  | { paymentStatus: 'outstanding' }
  | { pendingChanges: 'true' };

export interface TaskKind {
  key: 'review' | 'changes' | 'documents' | 'payments' | 'approvals';
  title: string;
  rules: readonly string[];
  /** Rule whose confirmed bulk action (reminder or admission) belongs to this group. */
  bulkRule?: 'ready' | 'missingDocuments' | 'paymentOpen';
  listFilter?: TaskListFilter;
}

/**
 * The kinds of work the office sees, in the order they are worked off: what looks wrong
 * first, then requests, documents, money, and finally what can be admitted. Rules the
 * engine adds later land in "Zu prüfen" until they are placed deliberately.
 */
export const taskKinds: readonly TaskKind[] = [
  {
    key: 'review',
    title: 'Zu prüfen',
    rules: [
      'displacement',
      'year',
      'duplicateStartNumber',
      'duplicatePerson',
      'duplicateVehicle',
      'capacityNear',
    ],
  },
  {
    key: 'changes',
    title: 'Änderungsanfragen',
    rules: ['entryChanges'],
    listFilter: { pendingChanges: 'true' },
  },
  {
    key: 'documents',
    title: 'Unterlagen prüfen',
    rules: [
      'missingDocuments',
      'expiredDocument',
      'expiredLicense',
      'minorGuardian',
    ],
    bulkRule: 'missingDocuments',
    listFilter: { missingDocuments: 'true' },
  },
  {
    key: 'payments',
    title: 'Zahlungen',
    rules: ['paymentOpen'],
    bulkRule: 'paymentOpen',
    listFilter: { paymentStatus: 'outstanding' },
  },
  {
    key: 'approvals',
    title: 'Freigaben',
    rules: ['ready', 'waitlistPromotion'],
    bulkRule: 'ready',
  },
];

export interface TaskGroup {
  kind: TaskKind;
  tasks: WorkbasketTask[];
}

/** One list, grouped by kind of work; empty kinds are left out. Order inside a group is the engine's priority. */
export function groupTasks(tasks: WorkbasketTask[]): TaskGroup[] {
  const known = new Set(taskKinds.flatMap((kind) => kind.rules));
  const ordered = prioritizedTasks(tasks);
  return taskKinds
    .map((kind) => ({
      kind,
      tasks: ordered.filter((task) =>
        kind.key === 'review'
          ? kind.rules.includes(task.ruleId) || !known.has(task.ruleId)
          : kind.rules.includes(task.ruleId),
      ),
    }))
    .filter((group) => group.tasks.length > 0);
}
