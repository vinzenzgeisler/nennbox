import { AppSelect, AppTextInput } from '@nennbox/ui';

export type JournalFilterState = {
  from: string;
  to: string;
  method: string;
  kind: string;
};

/** The four filter fields of the journal; shared by the desktop toolbar and the phone sheet. */
export function JournalFilterFields({
  value,
  onChange,
}: {
  value: JournalFilterState;
  onChange: (patch: Partial<JournalFilterState>) => void;
}) {
  return (
    <>
      <AppTextInput
        label="Von"
        type="date"
        value={value.from}
        onChange={(e) => onChange({ from: e.target.value })}
      />
      <AppTextInput
        label="Bis"
        type="date"
        value={value.to}
        onChange={(e) => onChange({ to: e.target.value })}
      />
      <AppSelect
        label="Zahlungsart"
        value={value.method}
        onChange={(e) => onChange({ method: e.target.value })}
      >
        <option value="">Alle</option>
        <option value="transfer">Überweisung</option>
        <option value="online">Online</option>
        <option value="cash">Bar vor Ort</option>
        <option value="card">Karte vor Ort</option>
      </AppSelect>
      <AppSelect
        label="Art"
        value={value.kind}
        onChange={(e) => onChange({ kind: e.target.value })}
      >
        <option value="">Alle</option>
        <option value="payment">Zahlungen</option>
        <option value="refund">Erstattungen</option>
        <option value="correction">Korrekturen</option>
      </AppSelect>
    </>
  );
}
