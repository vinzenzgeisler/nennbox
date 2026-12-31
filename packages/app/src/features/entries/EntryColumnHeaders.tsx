import type { Dispatch, SetStateAction } from 'react';
import { DataTableColumnMenu } from '@nennbox/ui';
import type { EntryQuery, WorkflowView } from './AdminEntriesModel.js';
import { entryColumnCopy } from './entry-column-copy.js';

export const entryTableLabels = [
  'Auswahl',
  'Nennung',
  'Klasse',
  'Status',
  'Vollständigkeit',
  'Aktionen',
];
export const entryTableHeaderClasses = [
  'nb-entry-column-label',
  undefined,
  undefined,
  undefined,
  undefined,
  'nb-entry-column-label',
];

/** Only adapters to the list query: filtering, paging and URL state remain in useEntryFilters. */
export function entryColumnHeaders({
  draft,
  setDraft,
  classes,
  workflow,
  changeSort,
  locale = 'de',
}: {
  draft: EntryQuery;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  classes: Array<{ id: string; name: string }>;
  workflow: WorkflowView | null;
  changeSort: (sort: string, direction?: string) => void;
  locale?: 'de' | 'en';
}) {
  const copy = entryColumnCopy[locale].messages;
  const options = (values: Array<[string, string]>) => [
    { value: '', label: copy.all },
    ...values.map(([value, label]) => ({ value, label })),
  ];
  const update = (key: keyof EntryQuery, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const group = (
    key: keyof EntryQuery,
    label: string,
    values: Array<[string, string]>,
  ) => ({
    label,
    value: draft[key] ?? '',
    options: options(values),
    onChange: (value: string) => update(key, value),
  });
  const sort = (key: string, label?: string) =>
    ['asc', 'desc'].map((direction) => ({
      label: [label, direction === 'asc' ? copy.ascending : copy.descending]
        .filter(Boolean)
        .join(': '),
      selected: draft.sort === key && draft.direction === direction,
      onSelect: () => changeSort(key, direction),
    }));
  return [
    <DataTableColumnMenu
      key="entry"
      label={copy.entry}
      resetLabel={copy.reset}
      actions={[
        ...sort('createdAt', copy.created),
        ...sort('requestedStartNumber', copy.number),
      ]}
    />,
    <DataTableColumnMenu
      key="class"
      label={copy.class}
      resetLabel={copy.reset}
      groups={[
        group(
          'classId',
          copy.class,
          classes.map((item) => [item.id, item.name]),
        ),
      ]}
      onReset={() => update('classId', '')}
    />,
    <DataTableColumnMenu
      key="status"
      label={copy.status}
      resetLabel={copy.reset}
      groups={[
        {
          ...group(
            'acceptanceStatus',
            copy.status,
            (workflow?.statuses ?? []).map((status) => [
              status.id ?? status.key,
              status.labels[locale],
            ]),
          ),
          onChange: (value) =>
            setDraft((current) => ({
              ...current,
              acceptanceStatus: value,
              pendingChanges: '',
            })),
        },
      ]}
      onReset={() => update('acceptanceStatus', '')}
      actions={sort('acceptanceStatus')}
    />,
    <DataTableColumnMenu
      key="completion"
      label={copy.completion}
      resetLabel={copy.reset}
      groups={[
        group('paymentStatus', copy.payment, [
          ['outstanding', copy.outstanding],
          ['open', copy.open],
          ['partially_paid', copy.partial],
          ['paid', copy.paid],
          ['not_required', copy.notRequired],
          ['not_relevant', copy.notRelevant],
        ]),
        group('missingDocuments', copy.documents, [
          ['true', copy.missingDocuments],
        ]),
        group('waiverReceived', copy.waiver, [
          ['true', copy.received],
          ['false', copy.pending],
        ]),
      ]}
      onReset={() =>
        setDraft((current) => ({
          ...current,
          paymentStatus: '',
          missingDocuments: '',
          waiverReceived: '',
        }))
      }
    />,
  ];
}
