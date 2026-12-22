import { AppCheckbox } from '@nennbox/ui';

/** One existing setting covers both cash and the organizer's own card terminal. */
export function OnSitePaymentSetting({
  enabled,
  disabled = false,
  onChange,
}: {
  enabled: boolean;
  disabled?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <div>
      <AppCheckbox
        label="Kasse vor Ort anbieten"
        checked={enabled}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <p>
        Zahlung im Nennbüro am Veranstaltungstag: Bargeld oder Karte am eigenen
        Terminal. Buchen und Kasse abschließen unter Zahlungen → Kasse.
      </p>
    </div>
  );
}
