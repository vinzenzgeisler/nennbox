import { AppSegmented, AppSelect, AppTextInput } from '@nennbox/ui';
import type { ReceivableParams } from './paymentsApi.js';
import './payments.css';

export type ReceivableFilterState = {
  scope: ReceivableParams['scope'];
  filter: 'all' | 'overdue' | 'partial';
  method: string;
  search: string;
  sort: ReceivableParams['sort'];
};

type FilterProps = {
  value: ReceivableFilterState;
  methodOptions: ReadonlyArray<readonly [string, string]>;
  onChange: (patch: Partial<ReceivableFilterState>) => void;
};

/** Search and filters of the open-items list; only the offered payment methods appear. */
export function ReceivableFilters(props: FilterProps) {
  const { value, onChange } = props;
  return (
    <div className="nb-pay-toolbar" role="search">
      <AppTextInput
        label="Suche"
        placeholder="Name, E-Mail, Verwendungszweck"
        value={value.search}
        onChange={(event) => onChange({ search: event.target.value })}
      />
      <ReceivableFilterFields {...props} />
    </div>
  );
}

/** The selects and the quick filter; shared by the desktop toolbar and the phone sheet. */
export function ReceivableFilterFields({
  value,
  methodOptions,
  onChange,
}: FilterProps) {
  return (
    <>
      <AppSelect
        label="Anzeigen"
        value={value.scope}
        onChange={(event) =>
          onChange({
            scope: event.target.value as ReceivableFilterState['scope'],
          })
        }
      >
        <option value="open">Offene Posten</option>
        <option value="paid">Bezahlt</option>
        <option value="all">Alle</option>
      </AppSelect>
      <AppSelect
        label="Zahlungsart"
        value={value.method}
        onChange={(event) => onChange({ method: event.target.value })}
      >
        <option value="">Alle</option>
        {methodOptions.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </AppSelect>
      <AppSelect
        label="Sortierung"
        value={value.sort}
        onChange={(event) =>
          onChange({
            sort: event.target.value as ReceivableFilterState['sort'],
          })
        }
      >
        <option value="due">Fälligkeit</option>
        <option value="open">Offener Betrag</option>
        <option value="payer">Zahler</option>
        <option value="reference">Verwendungszweck</option>
      </AppSelect>
      <AppSegmented
        label="Filter"
        value={value.filter}
        onChange={(next) =>
          onChange({ filter: next as ReceivableFilterState['filter'] })
        }
        options={[
          { value: 'all', label: 'Alle' },
          { value: 'overdue', label: 'Überfällig' },
          { value: 'partial', label: 'Teilbezahlt' },
        ]}
      />
    </>
  );
}
