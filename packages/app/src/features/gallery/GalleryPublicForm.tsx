import { useState } from 'react';
import {
  Button,
  DetailActionBar,
  Field,
  RegistrationCard,
  RegistrationNotice,
  Steps,
  Toast,
} from '@nennbox/ui';

/** Live examples of the production form variants, separate from the design prototype. */
export function GalleryPublicForm() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [notice, setNotice] = useState(0);
  const steps = ['Start & Klasse', 'Fahrer', 'Übersicht'];
  return (
    <section className="registration nb-public-form">
      <h2>Öffentliches Formular · Produktionsbausteine</h2>
      <Steps
        variant="progress"
        steps={steps}
        current={step}
        label="Anmeldeschritte"
        completedLabel="Abgeschlossen"
        progressLabel="Fortschritt"
      />
      <div className="registration-layout">
        <RegistrationCard
          variant="step"
          id="gallery-public-form"
          titleId="gallery-step-title"
          title={steps[step]}
          description="Abschnittskarte mit Titel, Beschreibung und nativen Formularfeldern."
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) {
              setInvalid(true);
              setNotice((old) => old + 1);
              return;
            }
            setStep((old) => (old + 1) % steps.length);
          }}
        >
          <fieldset>
            <legend>{steps[step]}</legend>
            <Field
              label="Name"
              required
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setInvalid(false);
              }}
              hint="Hierhin gehört der vollständige Name."
              {...(invalid ? { error: 'Bitte fülle dieses Feld aus.' } : {})}
            />
          </fieldset>
          <RegistrationNotice variant="field" tone="info">
            Hinweis D: Fehler erscheinen nach dem Prüfen; die Eingabe bleibt
            erhalten.
          </RegistrationNotice>
          <div className="registration-footer">
            <DetailActionBar variant="form" label="Formularaktionen">
              {step > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep((old) => old - 1)}
                >
                  Zurück
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" form="gallery-public-form">
                Weiter: {steps[(step + 1) % steps.length]}
              </Button>
            </DetailActionBar>
          </div>
        </RegistrationCard>
        <RegistrationCard
          variant="summary"
          title="Deine Nennung"
          aria-label="Deine Nennung"
        >
          <dl>
            <div className="registration-summary-row">
              <dt>Fahrer</dt>
              <dd>{name || '—'}</dd>
            </div>
            <div className="registration-summary-row">
              <dt>Startmeldungen</dt>
              <dd>1</dd>
            </div>
          </dl>
        </RegistrationCard>
      </div>
      <RegistrationCard
        variant="review"
        title="Zusammenfassung mit Bearbeiten"
        action={
          <Button
            type="button"
            variant="text"
            onClick={() => {
              setStep(1);
              document.getElementById('gallery-step-title')?.focus();
            }}
          >
            Ändern
          </Button>
        }
      >
        <strong>{name || 'Noch kein Name'}</strong>
      </RegistrationCard>
      {notice > 0 && (
        <Toast
          key={notice}
          variant="feedback"
          duration={4000}
          dismissLabel=""
          onDismiss={() => setNotice(0)}
        >
          Bitte prüfe die fehlende Angabe.
        </Toast>
      )}
    </section>
  );
}
