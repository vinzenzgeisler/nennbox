import { AppView, AppActions, AppButton, AppNotice } from '@nennbox/ui';

export function TeamViewLoading({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <AppView>
      {error ? (
        <>
          <AppNotice tone="error">{error}</AppNotice>
          <AppActions>
            <AppButton onClick={onRetry}>Erneut versuchen</AppButton>
          </AppActions>
        </>
      ) : (
        <p role="status">Team wird geladen …</p>
      )}
    </AppView>
  );
}
