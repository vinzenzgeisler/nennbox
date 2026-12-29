import { AppButton, EmptyState } from '@nennbox/ui';
export function TicketQueueEmpty({
  writable,
  onCreate,
}: {
  writable: boolean;
  onCreate: () => void;
}) {
  return (
    <EmptyState
      title="Keine Tickets für diese Auswahl."
      description="Neue Fragen und Antworten erscheinen hier. Prüfe bei Bedarf die gewählten Filter."
      action={
        writable ? (
          <AppButton onClick={onCreate}>Neue Frage</AppButton>
        ) : undefined
      }
    />
  );
}
