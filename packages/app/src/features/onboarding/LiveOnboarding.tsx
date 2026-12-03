import { useEffect, useRef, useState } from 'react';
import {
  AppButton,
  AppNotice,
  OnboardingField,
  OnboardingShell,
  QuestionStep,
  Signet,
  StepActions,
} from '@nennbox/ui';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { initialState } from '../event-setup/eventSetupState.js';
import type { SetupEvent } from '../event-setup/eventSetupApi.js';
import { EventSetupClasses } from '../event-setup/EventSetupClasses.js';
import { RegistrationWindowFields } from '../event-setup/RegistrationWindowFields.js';
import { EventOrganizerFields } from '../event-setup/EventOrganizerFields.js';
import { RegistrationPaymentSettings } from '../registration/RegistrationPaymentSettings.js';
import { LiveBasics } from './LiveBasics.js';
import { loadLiveDraft } from './liveDraft.js';
import { saveLiveDraft } from './saveLiveDraft.js';
import './onboarding.css';
import './onboarding-form.css';

const titles = [
  'Wie heißt eure Veranstaltung?',
  'Welche Klassen starten?',
  'Wie wird bezahlt?',
  'Entwurf prüfen',
];

export function LiveOnboarding({
  templateId = '',
  onCreated,
  onCancel,
}: {
  templateId?: string;
  onCreated: (event: SetupEvent) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initialState().draft);
  const [payments, setPayments] = useState(
    defaultRegistrationFormConfig.payments,
  );
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refundProblem, setRefundProblem] = useState<string | null>(null);
  const lock = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void loadLiveDraft(templateId, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        setDraft(value.draft);
        setPayments(value.payments);
        setLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            'Vorlage und Zahlungsdaten konnten nicht geladen werden. Bitte erneut öffnen.',
          );
      });
    return () => controller.abort();
  }, [templateId]);
  const next = async () => {
    if (lock.current || !loaded || !form.current?.reportValidity()) return;
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (refundProblem) {
      setError(refundProblem);
      setStep(2);
      return;
    }
    if (
      (draft.accountName.trim() || draft.iban.trim()) &&
      (!draft.accountName.trim() || !draft.iban.trim())
    ) {
      setError('Kontoinhaber und IBAN bitte gemeinsam angeben.');
      setStep(2);
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const event = await saveLiveDraft(draft, payments, (created) =>
        setDraft((current) => ({ ...current, id: created.id })),
      );
      onCreated(event);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Speichern fehlgeschlagen. Bitte erneut versuchen.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <OnboardingShell
      brand={
        <span className="nb-app-brand">
          <Signet />
          <strong>NENNBOX</strong>
        </span>
      }
      title="Veranstaltung einrichten"
      position={`${step + 1} von 4`}
      progress={(step + 1) / 4}
      progressLabel="Fortschritt der Einrichtung"
      headerEnd={
        onCancel && (
          <AppButton tone="ghost" disabled={busy} onClick={onCancel}>
            Zurück zur App
          </AppButton>
        )
      }
      actions={
        <StepActions
          backLabel="Zurück"
          onBack={
            step > 0 && !draft.id && !busy ? () => setStep(step - 1) : undefined
          }
          continueLabel={
            busy
              ? 'Wird gespeichert …'
              : step === 3
                ? 'Entwurf anlegen'
                : 'Weiter'
          }
          onContinue={() => void next()}
          continueDisabled={!loaded || busy}
        />
      }
    >
      <QuestionStep
        eyebrow={`Schritt ${step + 1} · Veranstaltung`}
        title={titles[step]!}
        lead={
          templateId
            ? 'Einstellungen der vorigen Veranstaltung als Ausgangspunkt. Keine Nennungen oder Teilnehmerdaten werden übernommen.'
            : 'Eure Angaben werden als echte Veranstaltung gespeichert. Die Nennung bleibt geschlossen.'
        }
      >
        {error && <AppNotice tone="error">{error}</AppNotice>}
        {!loaded ? (
          <p role="status">Einstellungen werden geladen …</p>
        ) : (
          <form
            ref={form}
            onSubmit={(event) => {
              event.preventDefault();
              void next();
            }}
          >
            <div className="nb-onb-fields">
              {step === 0 && (
                <>
                  <LiveBasics draft={draft} setDraft={setDraft} />
                  <RegistrationWindowFields
                    draft={draft}
                    setDraft={setDraft}
                    busy={busy}
                  />
                </>
              )}
              {step === 1 && (
                <>
                  <EventSetupClasses
                    draft={draft}
                    setDraft={setDraft}
                    busy={busy}
                  />
                  {draft.classes.map((item, index) => (
                    <OnboardingField
                      key={index}
                      label={`Kapazität Klasse ${index + 1}`}
                      type="number"
                      min="1"
                      value={item.maxParticipants ?? ''}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          classes: current.classes.map((row, i) =>
                            i === index
                              ? {
                                  ...row,
                                  maxParticipants: event.target.value
                                    ? Number(event.target.value)
                                    : null,
                                }
                              : row,
                          ),
                        }))
                      }
                    />
                  ))}
                  <AppButton
                    type="button"
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        classes: [
                          ...current.classes,
                          { name: '', code: '', fee: '', vehicleType: 'car' },
                        ],
                      }))
                    }
                  >
                    Klasse hinzufügen
                  </AppButton>
                </>
              )}
              {step === 2 && (
                <EventOrganizerFields
                  draft={draft}
                  setDraft={setDraft}
                  busy={busy}
                  onClearRecipient={() =>
                    setDraft((current) => ({
                      ...current,
                      accountName: '',
                      recipientAddress: '',
                      iban: '',
                      bic: '',
                    }))
                  }
                  paymentSettings={
                    <RegistrationPaymentSettings
                      config={{ ...defaultRegistrationFormConfig, payments }}
                      updateConfig={(update) =>
                        setPayments(
                          update({ ...defaultRegistrationFormConfig, payments })
                            .payments,
                        )
                      }
                      onRefundProblem={setRefundProblem}
                      showProblems
                    />
                  }
                />
              )}
              {step === 3 && (
                <>
                  <dl className="nb-onb-summary">
                    <dt>Veranstaltung</dt>
                    <dd>{draft.name}</dd>
                    <dt>Termin</dt>
                    <dd>
                      {draft.startsOn} – {draft.endsOn}
                    </dd>
                    <dt>Klassen</dt>
                    <dd>
                      {draft.classes
                        .map((item) => `${item.name}: ${item.fee} €`)
                        .join(', ')}
                    </dd>
                    <dt>Zahlung</dt>
                    <dd>
                      {payments.bankTransfer
                        ? 'Überweisung'
                        : 'Keine Überweisung'}{' '}
                      ·{' '}
                      {payments.onlineEnabled
                        ? 'Online (Stripe)'
                        : 'Keine Online-Zahlung'}{' '}
                      · Bar/Karte vor Ort möglich
                    </dd>
                  </dl>
                  <p>
                    Die Veranstaltung bleibt ein Entwurf. Danach kannst du
                    Teilnahmebedingungen, Formular und Nennungsablauf in den
                    Einstellungen prüfen und die Nennung öffnen.
                  </p>
                  {draft.id && (
                    <p>
                      Der Entwurf ist bereits angelegt. Erneut versuchen ergänzt
                      nur die noch fehlenden Zahlungseinstellungen.
                    </p>
                  )}
                </>
              )}
            </div>
          </form>
        )}
      </QuestionStep>
    </OnboardingShell>
  );
}
