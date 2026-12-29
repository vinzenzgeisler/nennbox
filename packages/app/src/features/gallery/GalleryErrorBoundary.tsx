import { useState } from 'react';
import { Button, ErrorBoundary, ErrorPage } from '@nennbox/ui';
function Example({ broken }: { broken: boolean }) {
  if (broken) throw new Error('Demonstration');
  return <p>Inhalt verfügbar</p>;
}
export function GalleryErrorBoundary() {
  const [broken, setBroken] = useState(false);
  return (
    <section>
      <h2>Fehlergrenze</h2>
      <Button onClick={() => setBroken(true)}>
        Inhaltsfehler demonstrieren
      </Button>
      <ErrorBoundary
        key={String(broken)}
        fallback={
          <ErrorPage
            code="500"
            title="Das hat nicht geklappt"
            description="Die umgebende Seite bleibt bedienbar."
            action={
              <Button onClick={() => setBroken(false)}>Erneut versuchen</Button>
            }
          />
        }
      >
        <Example broken={broken} />
      </ErrorBoundary>
    </section>
  );
}
