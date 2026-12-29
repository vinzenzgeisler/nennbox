import { AppOptionCard, AppOptionCards } from '@nennbox/ui';
import type { PrintSettings } from './printApi.js';

type Mode = PrintSettings['waiverMode'];

export const WAIVER_MODES: readonly {
  value: Mode;
  label: string;
  description: string;
}[] = [
  {
    value: 'on_site',
    label: 'Vor Ort unterschreiben und nachhalten',
    description:
      'Der Haftverzicht wird am Veranstaltungstag unterschrieben. Vorab gilt er nicht als fehlend, am Veranstaltungstag wird er nachgehalten.',
  },
  {
    value: 'advance',
    label: 'Vorab zum Ausdrucken bereitstellen',
    description:
      'Teilnehmer bringen den unterschriebenen Haftverzicht mit. Er gilt vorab als offen, bis der Eingang markiert ist.',
  },
  {
    value: 'off',
    label: 'Nicht nachhalten',
    description:
      'Der Haftverzicht erscheint nirgends als offen oder fehlend: kein Haken, kein Zähler, keine Aufgabe.',
  },
];

export function WaiverModeFields({
  value,
  disabled,
  onChange,
}: {
  value: Mode;
  disabled: boolean;
  onChange: (mode: Mode) => void;
}) {
  return (
    <AppOptionCards label="Wie wird der Haftverzicht behandelt?">
      {WAIVER_MODES.map((mode) => (
        <AppOptionCard
          key={mode.value}
          name="waiver-mode"
          label={mode.label}
          description={mode.description}
          checked={value === mode.value}
          disabled={disabled}
          onChange={() => onChange(mode.value)}
        />
      ))}
    </AppOptionCards>
  );
}
