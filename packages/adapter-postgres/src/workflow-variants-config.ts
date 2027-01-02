import type { EntryWorkflow, EntryWorkflowStatus } from '@nennbox/core';

export interface WorkflowVariant {
  id: string;
  waitlist: boolean;
  rejection: boolean;
  preselection: boolean;
  custom: boolean;
  method: 'online' | 'transfer' | 'cash';
  timing: 'before' | 'after';
  waiver: 'on_site' | 'advance' | 'off';
}

/** Full factorial: 16 workflow shapes × 3 methods × 2 timings × 3 waiver modes. */
export const workflowVariants: WorkflowVariant[] = Array.from(
  { length: 16 },
  (_, bits) => ({
    waitlist: Boolean(bits & 1),
    rejection: Boolean(bits & 2),
    preselection: Boolean(bits & 4),
    custom: Boolean(bits & 8),
  }),
).flatMap((shape, index) =>
  (['online', 'transfer', 'cash'] as const).flatMap((method) =>
    (['before', 'after'] as const).flatMap((timing) =>
      (['on_site', 'advance', 'off'] as const).map((waiver) => ({
        ...shape,
        method,
        timing,
        waiver,
        id: `S${String(index).padStart(2, '0')}-${method}-${timing}-${waiver}`,
      })),
    ),
  ),
);

export function variantWorkflow(
  v: Pick<
    WorkflowVariant,
    'waitlist' | 'rejection' | 'preselection' | 'custom'
  >,
): EntryWorkflow {
  const status = (
    id: string,
    category: EntryWorkflowStatus['category'],
    meaning: NonNullable<EntryWorkflowStatus['meaning']>,
  ): EntryWorkflowStatus => ({
    id,
    key: id,
    category,
    meaning,
    labels: { de: id, en: id },
    color: '#112233',
  });
  const statuses = [
    status('pending', 'pending', 'new'),
    ...(v.preselection ? [status('review', 'pending', 'in_progress')] : []),
    ...(v.waitlist ? [status('waiting', 'waitlisted', 'in_progress')] : []),
    status('admitted', 'accepted', 'done'),
    ...(v.custom ? [status('confirmed', 'accepted', 'done')] : []),
    status('withdrawn', 'withdrawn', 'not_relevant'),
    ...(v.rejection ? [status('declined', 'rejected', 'rejected')] : []),
  ];
  const edge = (from: string, to: string) => ({
    from,
    to,
    reasonRequired: true,
  });
  const active = statuses.filter(
    (s) => !['withdrawn', 'rejected'].includes(s.category),
  );
  return {
    version: 1,
    statuses,
    transitions: [
      edge('pending', v.preselection ? 'review' : 'admitted'),
      ...(v.preselection ? [edge('review', 'admitted')] : []),
      ...(v.waitlist
        ? [
            edge('pending', 'waiting'),
            edge('waiting', v.preselection ? 'review' : 'admitted'),
          ]
        : []),
      ...(v.custom ? [edge('admitted', 'confirmed')] : []),
      ...active.flatMap((s) => [
        edge(s.id!, 'withdrawn'),
        ...(v.rejection ? [edge(s.id!, 'declined')] : []),
      ]),
      // Released entries can deliberately be reopened; only forward edges form a DAG.
      { ...edge('withdrawn', 'pending'), reopen: true },
      ...(v.rejection
        ? [{ ...edge('declined', 'pending'), reopen: true }]
        : []),
    ],
  };
}
