import { GalleryErrorBoundary } from './GalleryErrorBoundary.js';
import { useState } from 'react';
import {
  Banner,
  Button,
  ButtonLink,
  DateInput,
  Dialog,
  ImageLightbox,
  Disclosure,
  EmptyState,
  Skeleton,
  ErrorPage,
  FileUpload,
  FilterBar,
  FormSection,
  Inline,
  PageHeader,
  Pagination,
  Stack,
  Tabs,
  Textarea,
  TextInput,
} from '@nennbox/ui';

export function GalleryAdvancedComponents() {
  const [tab, setTab] = useState('list');
  const [page, setPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const tabs = [
    { id: 'list', label: 'Liste', content: 'Listeninhalt' },
    { id: 'overview', label: 'Übersicht', content: 'Übersichtsinhalte' },
  ];
  return (
    <section className="nb-gallery-advanced">
      <h2>Formulare und Seitenstruktur</h2>
      <PageHeader
        title="Veranstaltung"
        eyebrow="Verwaltung"
        description="Seitentitel, Kontext und Aktionen"
        actions={<Button>Aktion</Button>}
      />
      <FilterBar
        label="Nennungen filtern"
        actions={<Button variant="secondary">Filter zurücksetzen</Button>}
      >
        <TextInput
          label="Suche"
          type="search"
          placeholder="Name oder Startnummer"
        />
        <DateInput label="Datum" />
      </FilterBar>
      <FormSection
        title="Teilnehmerangaben"
        description="Eingaben mit Hilfetext und Fehlerzustand"
      >
        <TextInput label="Name" hint="Vor- und Nachname" />
        <TextInput
          label="Startnummer"
          error="Bitte eine gültige Nummer eingeben."
        />
        <Textarea label="Hinweise" rows={3} />
        <FileUpload
          label="Fahrzeugbild"
          hint="PNG, JPEG oder WebP"
          selectedFileName="fahrzeugfoto.jpg"
        />
      </FormSection>
      <h2>ImageLightbox · Fahrzeugfoto</h2>
      <ImageLightbox
        src={
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#e4eae3"/><path d="M90 270v-60l90-20 65-80h160l80 80 65 20v60Z" fill="#193b30"/><circle cx="190" cy="270" r="40"/><circle cx="450" cy="270" r="40"/></svg>',
          )
        }
        alt="Honda RS 250"
      />
      <h2>Navigation und Inhalte</h2>
      <Tabs
        label="Inhaltsansicht"
        tabs={tabs}
        selected={tab}
        onChange={setTab}
      />
      <Disclosure label="Weitere Angaben">Erweiterte Informationen</Disclosure>
      <Inline>
        <Button onClick={() => setDialogOpen(true)}>Dialog öffnen</Button>
      </Inline>
      <Stack gap={2}>
        <Banner tone="info" title="Hinweis">
          Kontextuelle Information
        </Banner>
        <Banner tone="success" title="Erledigt">
          Änderung gespeichert
        </Banner>
        <Banner tone="warning" title="Achtung">
          Angabe bitte prüfen
        </Banner>
        <Banner tone="error" title="Fehler">
          Speichern nicht möglich
        </Banner>
      </Stack>
      <Dialog
        open={dialogOpen}
        title="Änderung bestätigen"
        closeLabel="Dialog schließen"
        onClose={() => setDialogOpen(false)}
        actions={
          <Button onClick={() => setDialogOpen(false)}>Schließen</Button>
        }
      >
        Die Änderung wird nach dem Bestätigen gespeichert.
      </Dialog>
      <Pagination
        page={page}
        pageCount={4}
        previousLabel="Zurück"
        nextLabel="Weiter"
        pageLabel={(current, count) => `Seite ${current} von ${count}`}
        onPageChange={setPage}
      />
      <GalleryErrorBoundary />
      <h2>Leer-, Lade- und Fehlerzustände</h2>
      <Skeleton label="Nennungen werden geladen …" />
      <Skeleton label="Formular wird geladen …" layout="form" rows={3} />
      <ErrorPage
        code="500"
        title="Das hat nicht geklappt"
        description="Bitte versuche es erneut."
        action={
          <Button onClick={() => window.location.reload()}>
            Erneut versuchen
          </Button>
        }
      />
      <ButtonLink href="#">Zur Übersicht</ButtonLink>
      <Stack>
        <EmptyState
          title="Keine Nennungen"
          description="Es gibt noch keine Nennungen für diese Veranstaltung."
          action={<Button>Einladung teilen</Button>}
        />
      </Stack>
    </section>
  );
}
