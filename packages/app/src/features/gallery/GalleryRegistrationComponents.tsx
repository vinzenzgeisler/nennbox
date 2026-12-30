import { GalleryParticipant } from './GalleryParticipant.js';
import { GalleryPublicForm } from './GalleryPublicForm.js';
import { useState } from 'react';
import {
  AppButton,
  RegistrationCard,
  RegistrationDetails,
  RegistrationDetail,
  RegistrationField,
  RegistrationNotice,
  RegistrationOptionCard,
  RegistrationUpload,
  deriveRegistrationPalette,
  registrationAccentNotice,
  registrationClubs,
  registrationPaletteVariables,
} from '@nennbox/ui';
import type { CSSProperties } from 'react';

export function GalleryRegistrationComponents() {
  const [value, setValue] = useState('Porsche');
  const [paymentExample, setPaymentExample] = useState(false);
  return (
    <>
      <section
        className="nb-reg"
        style={
          registrationPaletteVariables(
            deriveRegistrationPalette('#1F4E79'),
          ) as CSSProperties
        }
      >
        <h2>Nennformular (Prototyp)</h2>
        <RegistrationCard title="Zahlungsaktion · AppButton im Teilnehmerstil">
          <RegistrationDetails label="Deine Zahlung">
            <RegistrationDetail label="Veranstaltung">
              Historischer Bergpreis 2027
            </RegistrationDetail>
            <RegistrationDetail label="Fahrer">Max Muster</RegistrationDetail>
            <RegistrationDetail label="Fahrzeug / Klasse">
              BMW R50 · A · #42
            </RegistrationDetail>
            <RegistrationDetail label="Jetzt fällig">
              42,00 €
            </RegistrationDetail>
          </RegistrationDetails>
          <AppButton
            appearance="registration"
            tone="primary"
            disabled={paymentExample}
            onClick={() => setPaymentExample(true)}
          >
            {paymentExample
              ? 'Zahlung wird verarbeitet …'
              : 'Jetzt bezahlen (Beispiel)'}
          </AppButton>
          {paymentExample && (
            <AppButton
              appearance="registration"
              onClick={() => setPaymentExample(false)}
            >
              Beispiel zurücksetzen
            </AppButton>
          )}
        </RegistrationCard>
        {(import.meta.env.DEV ||
          import.meta.env.VITE_REGISTRATION_PREVIEW === 'true') && (
          <p>
            <a href="/app/registration-preview">
              Lokalen Nennformular-Prototyp öffnen
            </a>
          </p>
        )}
        <div className="nb-gallery-grid">
          <RegistrationField
            label="Hersteller"
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <RegistrationField
            label="Transponder-Nr."
            placeholder="Bitte eintragen"
          />
          <RegistrationField
            label="E-Mail-Adresse"
            error="Bitte gib eine gültige E-Mail-Adresse ein."
            defaultValue="tom@beispiel"
          />
          <RegistrationField
            label="Startgeld"
            readOnly
            value="110,00 €"
            hint="Ergibt sich aus der Klasse."
          />
        </div>
        <RegistrationCard
          title="Startmeldung 1"
          action={<strong>110 €</strong>}
        >
          <p>Serienwagen über 1600 cm³</p>
          <RegistrationCard title="Ersatzfahrzeug" inset>
            <p>zählt nicht als Startmeldung · 0 €</p>
          </RegistrationCard>
        </RegistrationCard>
        <fieldset>
          <legend>Radio-Karten</legend>
          <RegistrationOptionCard
            name="gallery-class"
            label="Serienwagen bis 1600 cm³"
            price="90 €"
            detail="22 von 50 Plätzen frei"
            defaultChecked
          />
          <RegistrationOptionCard
            name="gallery-class"
            label="Rennwagen"
            price="130 €"
            detail="ausgebucht · 3 auf der Warteliste"
            unavailable
          />
        </fieldset>
        <h3>Vereinsfarben aus einem Ton</h3>
        <div className="nb-gallery-grid">
          {registrationClubs.slice(0, 6).map((club) => {
            const palette = deriveRegistrationPalette(club.accent);
            const notice = registrationAccentNotice(palette);
            return (
              <div
                key={club.id}
                style={registrationPaletteVariables(palette) as CSSProperties}
              >
                <strong>{club.name}</strong>
                <RegistrationOptionCard
                  name={`gallery-${club.id}`}
                  label="Serienwagen über 1600 cm³"
                  price="110 €"
                  detail="8 von 50 Plätzen frei"
                  defaultChecked
                />
                <p>
                  {club.accent} → {palette.base}
                  {notice &&
                    ` · ${{ darkened: 'abgedunkelt', lightened: 'aufgehellt', nearSuccess: 'nah am Erfolgsgrün' }[notice]}`}
                </p>
              </div>
            );
          })}
        </div>
        <RegistrationNotice>
          Dein Beifahrer ergänzt seine Daten selbst.
        </RegistrationNotice>
        <RegistrationNotice tone="warning">
          Rennwagen ist ausgebucht. Du kannst auf die Warteliste.
        </RegistrationNotice>
        <RegistrationNotice tone="error">
          Bitte prüfe deine Angaben und versuche es erneut.
        </RegistrationNotice>
        <RegistrationNotice tone="success">
          Lizenz lokal bereit.
        </RegistrationNotice>
        <RegistrationUpload
          label="Fahrzeugpass"
          required
          onSelect={() => undefined}
        />
        <RegistrationUpload
          label="Lizenz"
          state="success"
          detail="lizenz.jpg · 1,4 MB"
        />
        <RegistrationUpload
          label="Fahrzeugschein"
          state="uploading"
          progress={45}
        />
        <RegistrationUpload
          label="Sonstiger Nachweis"
          state="error"
          error="Lade eine Datei als PDF, JPG oder PNG hoch."
        />
        <AppButton>Weiter</AppButton>
      </section>
      <GalleryPublicForm />
      <GalleryParticipant />
    </>
  );
}
