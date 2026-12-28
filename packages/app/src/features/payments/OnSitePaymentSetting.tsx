import { AppCheckbox, AppSection, AppChip, AppValueRow } from '@nennbox/ui';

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
    <AppSection
      title="Kasse vor Ort"
      appearance="card"
      status={<AppChip>{enabled ? 'Aktiv' : 'Aus'}</AppChip>}
      description="Zahlung im Nennbüro am Veranstaltungstag."
    >
      <AppValueRow label="Status">{enabled ? 'Aktiv' : 'Aus'}</AppValueRow>
      <AppCheckbox
        label="Kasse vor Ort anbieten"
        checked={enabled}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <p>
        Bargeld oder Karte am eigenen Terminal: Diese Einstellung gilt für beide
        Zahlungswege gemeinsam, unabhängig von Stripe.
      </p>
      {enabled && (
        <p>
          Für Teilnehmende ist die Zahlung vor Ort möglich. Der Betrag bleibt
          bis zur Buchung der Zahlung offen.
        </p>
      )}
      <p>Buchen und Kasse abschließen unter Zahlungen → Kasse.</p>
    </AppSection>
  );
}
