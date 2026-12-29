import { useState } from 'react';
import {
  RegistrationUpload,
  ParticipantDocumentCard,
  ParticipantDocumentGrid,
  Dialog,
  Button,
  Field,
  FieldTextarea,
  FormSection,
  ParticipantBackLink,
  ParticipantCard,
  ParticipantHeading,
  ParticipantLinks,
  ParticipantShell,
  ParticipantIdentity,
  ParticipantAccount,
  ParticipantLanguage,
  ParticipantRecord,
  RegistrationNotice,
  ParticipantMemoryGrid,
  ParticipantMemoryGroup,
  ParticipantMemoryVehicle,
} from '@nennbox/ui';

/** Participant production primitives; all example links resolve within the catalog. */
export function GalleryParticipant() {
  const [securityOpen, setSecurityOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [locale, setLocale] = useState('de');
  const [rememberedPhone, setRememberedPhone] = useState(true);
  const links = [
    {
      label: 'Angaben ändern',
      description: 'Persönliche Daten und Fahrzeug',
      href: '#participant-fields',
      icon: '✎',
    },
    {
      label: 'Unterlagen',
      description: 'Informationen für deinen Start',
      href: '#participant-documents',
      icon: '↑',
    },
  ];
  return (
    <section id="participant-components">
      <h2>Teilnehmerbereich · Produktionsbausteine</h2>
      <ParticipantMemoryGrid>
        <ParticipantCard title="Gedächtnis · Auswahlvorschau">
          <ParticipantMemoryGroup
            label="Telefon"
            detailsLabel="Details prüfen"
            items={[
              {
                id: 'phone',
                label: 'Telefon',
                preview: '+49 171 1234567',
                selected: rememberedPhone,
              },
            ]}
            onToggle={(_id, selected) => setRememberedPhone(selected)}
          />
        </ParticipantCard>
        <ParticipantCard title="Gedächtnis · Meine Fahrzeuge">
          <ParticipantMemoryVehicle
            label="Yamaha TZ 250"
            description="1981 · 250 cm³"
          />
        </ParticipantCard>
      </ParticipantMemoryGrid>
      <ParticipantShell
        brand={
          <ParticipantIdentity
            name="MSC Bergland"
            href="#participant-components"
          />
        }
        tools={
          <>
            <ParticipantLanguage
              label="Sprache"
              value={locale}
              options={[
                { value: 'de', label: 'Deutsch' },
                { value: 'en', label: 'English' },
              ]}
              onChange={setLocale}
            />
            <ParticipantAccount
              name="Paul Hagedorn"
              label="Einstellungen öffnen"
              href="#participant-fields"
            />
          </>
        }
        tabs={[
          {
            id: 'overview',
            label: 'Übersicht',
            href: '#participant-components',
          },
          { id: 'entry', label: 'Nennung', href: '#participant-fields' },
          {
            id: 'documents',
            label: 'Unterlagen',
            href: '#participant-documents',
          },
        ]}
        activeTab="overview"
        footer={<a href="#participant-components">Zur Komponentenübersicht</a>}
      >
        <Button onClick={() => setSecurityOpen(true)}>
          Sicherheitsdialog öffnen
        </Button>
        <Dialog
          appearance="participant"
          open={securityOpen}
          title="Deine Angaben schützen"
          closeLabel="Schließen"
          onClose={() => setSecurityOpen(false)}
          actions={
            <Button variant="secondary" onClick={() => setSecurityOpen(false)}>
              Schließen
            </Button>
          }
        >
          <p>Bestätige kurz, dass du es bist.</p>
          <Field
            label="Postleitzahl der Nennung"
            error="Bitte prüfe deine Angabe. Noch 1 Versuch."
            announceError
          />
        </Dialog>
        <ParticipantDocumentGrid>
          {(
            [
              ['missing', 'Benötigt'],
              ['uploaded', 'Eingegangen'],
              ['rejected', 'Abgelehnt'],
              ['reviewed', 'Geprüft'],
            ] as const
          ).map(([status, statusLabel]) => (
            <ParticipantDocumentCard
              key={status}
              title="Fahrerlizenz"
              context="Auto · M4"
              status={status}
              statusLabel={statusLabel}
            >
              <p>
                {status === 'rejected'
                  ? 'Die Lizenznummer ist nicht lesbar.'
                  : status === 'missing'
                    ? 'Lade deine gültige Lizenz hoch.'
                    : 'Lizenz.pdf'}
              </p>
            </ParticipantDocumentCard>
          ))}
        </ParticipantDocumentGrid>
        <ParticipantRecord title="Fahrerlizenz">
          <p>Wird geprüft</p>
        </ParticipantRecord>
        <ParticipantBackLink href="#participant-components">
          Zur Übersicht
        </ParticipantBackLink>
        <ParticipantHeading
          eyebrow="Historischer Bergpreis"
          title="Hallo Paul"
          description="Hier ist alles für deinen Start."
          aside="Deine Nennung"
        />
        <ParticipantCard
          title="Dein nächster Schritt"
          emphasis
          action={<a href="#participant-documents">Unterlagen ansehen →</a>}
        >
          <RegistrationNotice variant="field">
            Alle wichtigen Informationen an einem Ort.
          </RegistrationNotice>
        </ParticipantCard>
        <ParticipantLinks items={links} mobileOnly />
        <ParticipantCard title="Meine Nennung">
          <ParticipantLinks items={links} />
        </ParticipantCard>
        <ParticipantCard title="Deine Angaben">
          <div id="participant-fields">
            <FormSection title="Persönliche Angaben" variant="registration">
              <Field label="Name" defaultValue="Paul Hagedorn" />
              <Field
                label="Bestätigungscode"
                error="Bitte prüfe deinen Code."
              />
              <FieldTextarea label="Fahrzeughistorie" />
            </FormSection>
          </div>
        </ParticipantCard>
        <ParticipantCard title="Unterlagen">
          <p id="participant-documents">
            Hier findest du die Informationen für deinen Start.
          </p>
          <RegistrationUpload
            label="Nachweis"
            detail={file?.name ?? 'PDF, JPG oder PNG'}
            state={file ? 'success' : 'empty'}
            onSelect={setFile}
            onRemove={() => setFile(null)}
          />
        </ParticipantCard>
      </ParticipantShell>
    </section>
  );
}
