import {
  Button,
  EmptyState,
  AppNotice,
  AppButton,
  AppEmptyState,
  Skeleton,
} from '@nennbox/ui';
import { useContext } from 'react';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import type { RemoteErrorKind } from './apiRequest.js';

const EXPLANATION: Record<RemoteErrorKind, string> = {
  unauthorized: 'Bitte melde dich erneut an.',
  forbidden: 'Dein Konto darf das nicht ansehen.',
  'not-found':
    'Dafür gibt es noch keine Daten. Prüfe, ob die Veranstaltung geöffnet ist.',
  unavailable:
    'Der Server antwortet gerade nicht. Bereits geladene Inhalte sind möglicherweise nicht aktuell.',
};

/** Failure of a loaded view; only a transient failure offers a retry. */
export function RemoteError({
  subject,
  kind,
  onRetry,
  appDesign = false,
}: {
  subject: string;
  kind: RemoteErrorKind;
  onRetry: () => void;
  appDesign?: boolean;
}) {
  if (appDesign)
    return (
      <AppNotice tone="error" title={`${subject} konnte nicht geladen werden.`}>
        <p>{EXPLANATION[kind]}</p>
        {kind === 'unavailable' && (
          <AppButton onClick={onRetry}>Erneut versuchen</AppButton>
        )}
      </AppNotice>
    );
  return (
    <AppNotice tone="error" title={`${subject} konnte nicht geladen werden.`}>
      <p>{EXPLANATION[kind]}</p>
      {kind === 'unavailable' && (
        <Button variant="secondary" onClick={onRetry}>
          Erneut versuchen
        </Button>
      )}
    </AppNotice>
  );
}

export function NoEventSelected({
  appDesign = false,
}: {
  appDesign?: boolean;
}) {
  const open = useContext(MobileShellContext).event?.open;
  if (appDesign)
    return (
      <AppEmptyState
        title="Keine Veranstaltung gewählt"
        description={
          open
            ? 'Wähle eine Veranstaltung.'
            : 'Wähle oben links eine Veranstaltung.'
        }
        action={
          open && <AppButton onClick={open}>Veranstaltung wählen</AppButton>
        }
      />
    );
  return (
    <EmptyState
      title="Keine Veranstaltung gewählt"
      description="Wähle oben links eine Veranstaltung."
    />
  );
}

export function LoadingNotice({ subject }: { subject: string }) {
  return <Skeleton label={`${subject} wird geladen …`} />;
}
