import { useId, useState } from 'react';
import './filters.css';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { AppButton, FilterBar, SelectField, TextInput } from '@nennbox/ui';
import type { EntryQuery } from './AdminEntriesModel.js';
import {
  EntryWarningFilter,
  warningFilterChip,
  type EntryWarningFilterState,
} from './warnings/EntryWarningFilter.js';

const paymentLabels: Record<string, string> = {
  outstanding: 'Offen oder teilweise bezahlt',
  open: 'Offen',
  partially_paid: 'Teilweise bezahlt',
  paid: 'Bezahlt',
  not_required: 'Nicht erforderlich',
  not_relevant: 'Nicht relevant',
};

export function AdminEntryFilters({
  draft,
  setDraft,
  changeSort,
  classes,
  tabs,
  warningFilter,
}: {
  draft: EntryQuery;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  changeSort: (sort: string, direction?: string) => void;
  classes: Array<{ id: string; name: string }>;
  tabs?: ReactNode;
  warningFilter?: EntryWarningFilterState;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const filterId = useId();
  const sortId = useId();
  const sortLabels: Record<string, string> = {
    createdAt: 'Neueste zuerst',
    requestedStartNumber: 'Wunschstartnummer',
    acceptanceStatus: 'Nennungsstatus',
    verificationStatus: 'E-Mail-Prüfung',
  };
  const activeFilters = [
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
    ...warningFilterChip(warningFilter),
  ];
  return (
    <FilterBar
      label="Nennungen filtern"
      className="nb-entry-filters"
      tabs={tabs}
      activeFilters={activeFilters}
      onRemoveFilter={(id) =>
        id === 'warnings'
          ? warningFilter?.onChange('all')
          : setDraft((value) => ({ ...value, [id]: '' }))
      }
    >
      <div className="nb-entry-search">
        <TextInput
          label="Suche"
          type="search"
          placeholder="In Nennungen suchen"
          value={draft.search}
          maxLength={120}
          onChange={(e) =>
            setDraft((value) => ({ ...value, search: e.target.value }))
          }
        />
      </div>
      <AppButton
        tone="ghost"
        aria-expanded={filtersOpen}
        aria-controls={filterId}
        onClick={() => setFiltersOpen(!filtersOpen)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        Filter
      </AppButton>
      <AppButton
        className="nb-entry-sort"
        tone="ghost"
        aria-expanded={sortOpen}
        aria-controls={sortId}
        onClick={() => setSortOpen(!sortOpen)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3" />
        </svg>
        {sortLabels[draft.sort] ?? 'Sortierung'}
      </AppButton>
      <div
        id={filterId}
        className="nb-entry-filter-options"
        hidden={!filtersOpen}
      >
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
        {warningFilter && <EntryWarningFilter {...warningFilter} />}
      </div>
      <div id={sortId} className="nb-entry-filter-options" hidden={!sortOpen}>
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
      </div>
    </FilterBar>
  );
}
