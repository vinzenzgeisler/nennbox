import { AppCheckbox } from '@nennbox/ui';

/** Table-head checkbox: empty, some or all of the rows shown are selected. */
export function EntrySelectAllToggle({
  select: { state, count, setVisible },
}: {
  select: {
    state: 'none' | 'some' | 'all';
    count: number;
    setVisible: (selected: boolean) => void;
  };
}) {
  return (
    <AppCheckbox
      visuallyHiddenLabel
      label={
        state === 'all'
          ? `Auswahl der ${count} angezeigten Nennungen aufheben`
          : `Alle ${count} angezeigten Nennungen auswählen`
      }
      checked={state === 'all'}
      indeterminate={state === 'some'}
      disabled={count === 0}
      onChange={(event) => setVisible(event.target.checked)}
    />
  );
}
