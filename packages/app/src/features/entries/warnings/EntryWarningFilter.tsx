import { SelectField } from '@nennbox/ui';

export type EntryWarningFilterState = {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  count: number;
};

/** Chip for the active filter; the filter only applies once warnings are loaded. */
export function warningFilterChip(filter: EntryWarningFilterState | undefined) {
  if (!filter || filter.disabled || filter.value === 'all') return [];
  return [
    {
      id: 'warnings',
      label: filter.value === 'with' ? 'Mit Warnungen' : 'Ohne Warnungen',
      removeLabel: 'Warnungsfilter entfernen',
    },
  ];
}

export function EntryWarningFilter({
  value,
  onChange,
  disabled,
  count,
}: EntryWarningFilterState) {
  return (
    <SelectField
      label="Warnungen auf dieser Seite"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="all">Alle</option>
      <option value="with">Mit Warnungen ({count})</option>
      <option value="without">Ohne Warnungen</option>
    </SelectField>
  );
}
