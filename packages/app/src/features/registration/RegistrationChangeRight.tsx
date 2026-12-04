import { AppSelect } from '@nennbox/ui';
import type { FieldChangeRight } from '@nennbox/contracts';

export function RegistrationChangeRight({
  label,
  value,
  onChange,
}: {
  label: string;
  value: FieldChangeRight;
  onChange: (value: FieldChangeRight) => void;
}) {
  return (
    <AppSelect
      label={`${label} · Änderung nach Nennung`}
      value={value}
      onChange={(event) => onChange(event.target.value as FieldChangeRight)}
    >
      <option value="free">Frei änderbar</option>
      <option value="approval">Nur mit Freigabe</option>
      <option value="locked">Gesperrt</option>
    </AppSelect>
  );
}
