import { AppButton, AppEmptyState } from '@nennbox/ui';
export function ReceivablesEmpty({ onReset }: { onReset: () => void }) {
  return (
    <AppEmptyState
      title="Keine Posten"
      description="Offene Beträge erscheinen nach der ersten Zahlungsaufforderung. Prüfe bei Bedarf deine Filter."
      action={
        <AppButton tone="secondary" onClick={onReset}>
          Alle Posten ansehen
        </AppButton>
      }
    />
  );
}
