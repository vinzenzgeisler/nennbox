import type { Dispatch, SetStateAction } from 'react';
import { SelectField } from '@nennbox/ui';
import type { EntryQuery } from './AdminEntriesModel.js';
import {
  EntryWarningFilter,
  warningFilterChip,
  type EntryWarningFilterState,
} from './warnings/EntryWarningFilter.js';

export const paymentLabels: Record<string, string> = {
  outstanding: 'Offen oder teilweise bezahlt',
  open: 'Offen',
  partially_paid: 'Teilweise bezahlt',
  paid: 'Bezahlt',
  not_required: 'Nicht erforderlich',
  not_relevant: 'Nicht relevant',
};

export const sortLabels: Record<string, string> = {
  createdAt: 'Neueste zuerst',
  requestedStartNumber: 'Wunschstartnummer',
  acceptanceStatus: 'Nennungsstatus',
  verificationStatus: 'E-Mail-Prüfung',
};

/** Class, payment, waiver and warning filters; shared by the desktop bar and the phone sheet. */
export function EntryFilterFields({
  draft,
  setDraft,
  classes,
  warningFilter,
}: {
  draft: EntryQuery;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  classes: Array<{ id: string; name: string }>;
  warningFilter?: EntryWarningFilterState | undefined;
}) {
  return (
    <>
      <SelectField
        label="Klasse"
        value={draft.classId}
        onChange={(e) =>
          setDraft((value) => ({ ...value, classId: e.target.value }))
        }
      >
        <option value="">Alle</option>
        {classes.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Zahlung"
        value={draft.paymentStatus}
        onChange={(e) =>
          setDraft((value) => ({
            ...value,
            paymentStatus: e.target.value,
          }))
        }
      >
        <option value="">Alle</option>
        {Object.entries(paymentLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Haftverzicht"
        value={draft.waiverReceived ?? ''}
        onChange={(event) =>
          setDraft((value) => ({
            ...value,
            waiverReceived: event.target.value,
          }))
        }
      >
        <option value="">Alle</option>
        <option value="true">Eingegangen</option>
        <option value="false">Ausstehend</option>
      </SelectField>
      <SelectField
        label="Änderungswünsche"
        value={draft.pendingChanges ?? ''}
        onChange={(event) =>
          setDraft((value) => ({
            ...value,
            pendingChanges: event.target.value,
          }))
        }
      >
        <option value="">Alle</option>
        <option value="true">Freigabe ausstehend</option>
      </SelectField>
      {warningFilter && <EntryWarningFilter {...warningFilter} />}
    </>
  );
}

export function EntrySortField({
  draft,
  changeSort,
}: {
  draft: EntryQuery;
  changeSort: (sort: string, direction?: string) => void;
}) {
  return (
    <SelectField
      label="Sortierung"
      value={draft.sort}
      onChange={(e) => changeSort(e.target.value)}
    >
      <option value="createdAt">Neueste zuerst</option>
      <option value="requestedStartNumber">Wunschstartnummer</option>
      <option value="acceptanceStatus">Nennungsstatus</option>
      <option value="verificationStatus">E-Mail-Prüfung</option>
    </SelectField>
  );
}

export function activeEntryFilters(
  draft: EntryQuery,
  classes: Array<{ id: string; name: string }>,
  warningFilter?: EntryWarningFilterState | undefined,
) {
  return [
    ...(draft.waiverReceived
      ? [
          {
            id: 'waiverReceived',
            label: `Haftverzicht: ${draft.waiverReceived === 'true' ? 'Eingegangen' : 'Ausstehend'}`,
            removeLabel: 'Haftverzichtsfilter entfernen',
          },
        ]
      : []),
    ...(draft.classId
      ? [
          {
            id: 'classId',
            label: `Klasse: ${classes.find((item) => item.id === draft.classId)?.name ?? draft.classId}`,
            removeLabel: 'Klassenfilter entfernen',
          },
        ]
      : []),
    ...(draft.paymentStatus
      ? [
          {
            id: 'paymentStatus',
            label: `Zahlung: ${paymentLabels[draft.paymentStatus] ?? draft.paymentStatus}`,
            removeLabel: 'Zahlungsfilter entfernen',
          },
        ]
      : []),
    ...(draft.missingDocuments === 'true'
      ? [
          {
            id: 'missingDocuments',
            label: 'Unterlagen fehlen',
            removeLabel: 'Filter fehlende Unterlagen entfernen',
          },
        ]
      : []),
    ...(draft.pendingChanges === 'true'
      ? [
          {
            id: 'pendingChanges',
            label: 'Änderungswünsche: Freigabe ausstehend',
            removeLabel: 'Änderungswunschfilter entfernen',
          },
        ]
      : []),
    ...warningFilterChip(warningFilter),
  ];
}
