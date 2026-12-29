import { Skeleton, ErrorPage, Button } from '@nennbox/ui';

type AdminEntriesStateProps = {
  state: 'loading' | 'unauthorized' | 'forbidden' | 'unavailable';
};

export function AdminEntriesState({ state }: AdminEntriesStateProps) {
  if (state === 'loading')
    return <Skeleton label="Verwaltung wird geladen …" />;

  const messages = {
    unauthorized: {
      title: 'Anmeldung erforderlich',
      detail: 'Bitte erneut anmelden.',
    },
    forbidden: {
      title: 'Zugriff verweigert',
      detail: 'Dein Konto darf diese Veranstaltung nicht verwalten.',
    },
    unavailable: {
      title: 'Verwaltung nicht verfügbar',
      detail: 'Veranstaltungen konnten nicht geladen werden.',
    },
  } as const;
  const message = messages[state];

  return (
    <ErrorPage
      code={
        state === 'forbidden'
          ? '403'
          : state === 'unavailable'
            ? '500'
            : undefined
      }
      title={message.title}
      description={message.detail}
      action={
        state === 'unavailable' ? (
          <Button onClick={() => window.location.reload()}>
            Erneut versuchen
          </Button>
        ) : undefined
      }
    />
  );
}
