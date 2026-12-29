import { AppActions, AppButton, AppNotice } from '@nennbox/ui';

export function RegistrationFormActions({
  busy,
  dirty,
  problem,
  notice,
  onSave,
  onDiscard,
}: {
  busy: boolean;
  dirty: boolean;
  problem: string | null;
  notice: { text: string; tone: 'success' | 'info' | 'error' } | null;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <AppActions>
      <small aria-live="polite">
        {dirty || problem
          ? 'Änderungen nur im Entwurf · nicht gespeichert'
          : 'Keine ungespeicherten Änderungen'}
      </small>
      <AppButton
        type="button"
        disabled={busy || (!dirty && !problem)}
        onClick={onDiscard}
      >
        Verwerfen
      </AppButton>
      <AppButton tone="primary" type="button" disabled={busy} onClick={onSave}>
        {busy ? 'Wird gespeichert …' : 'Änderungen speichern'}
      </AppButton>
      {notice && <AppNotice tone={notice.tone}>{notice.text}</AppNotice>}
    </AppActions>
  );
}
