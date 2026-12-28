import { useState } from 'react';
import {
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
} from '@nennbox/ui';

/** Participant production primitives; all example links resolve within the catalog. */
export function GalleryParticipant() {
  const [locale, setLocale] = useState('de');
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
              <FieldTextarea label="Fahrzeughistorie" />
            </FormSection>
          </div>
        </ParticipantCard>
        <ParticipantCard title="Unterlagen">
          <p id="participant-documents">
            Hier findest du die Informationen für deinen Start.
          </p>
        </ParticipantCard>
      </ParticipantShell>
    </section>
  );
}
