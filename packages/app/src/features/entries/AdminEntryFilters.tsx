import { useId, useState } from 'react';
import './filters.css';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { AppButton, FilterBar, TextInput } from '@nennbox/ui';
import type { EntryQuery } from './AdminEntriesModel.js';
import type { EntryWarningFilterState } from './warnings/EntryWarningFilter.js';
import {
  EntryFilterFields,
  EntrySortField,
  activeEntryFilters,
  sortLabels,
} from './EntryFilterFields.js';

export function AdminEntryFilters({
  draft,
  setDraft,
  changeSort,
  classes,
  tabs,
  printAction,
  warningFilter,
}: {
  draft: EntryQuery;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  changeSort: (sort: string, direction?: string) => void;
  classes: Array<{ id: string; name: string }>;
  tabs?: ReactNode;
  printAction?: ReactNode;
  warningFilter?: EntryWarningFilterState;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const filterId = useId();
  const sortId = useId();
  const activeFilters = activeEntryFilters(draft, classes, warningFilter);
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
      {printAction}
      <div
        id={filterId}
        className="nb-entry-filter-options"
        hidden={!filtersOpen}
      >
        <EntryFilterFields
          draft={draft}
          setDraft={setDraft}
          classes={classes}
          warningFilter={warningFilter}
        />
      </div>
      <div id={sortId} className="nb-entry-filter-options" hidden={!sortOpen}>
        <EntrySortField draft={draft} changeSort={changeSort} />
      </div>
    </FilterBar>
  );
}
