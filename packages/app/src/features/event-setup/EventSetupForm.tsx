import { RegistrationWindowFields } from './RegistrationWindowFields.js';
import { EventLanguageFields } from './EventLanguageFields.js';
import { EventLifecycle } from './EventLifecycle.js';
import {
  AppButton,
  AppTextInput,
  AppSection,
  AppSelect,
  AppTextarea,
} from '@nennbox/ui';
import { EventSetupClasses } from './EventSetupClasses.js';
import type { FormEvent } from 'react';
import { EventOrganizerFields } from './EventOrganizerFields.js';
import { EventPaymentSettings } from './EventPaymentSettings.js';
import type { SetupDraft } from './eventSetupApi.js';

export function EventSetupForm({
  draft,
  setDraft,
  events,
  busy,
  onResume,
  onReset,
  onClearRecipient,
  onSubmit,
  onEventChanged,
  onDeleted,
  onNavigate,
}: {
  onDeleted?: (() => void) | undefined;
  onNavigate?: ((id: string, eventId?: string) => void) | undefined;
  onEventChanged?: (event: import('./eventSetupApi.js').SetupEvent) => void;
  draft: SetupDraft;
  setDraft: (draft: SetupDraft | ((current: SetupDraft) => SetupDraft)) => void;
  events: Array<{ id: string; name: string; status: string }>;
  busy: boolean;
  onResume: (id: string) => void;
  onReset: () => void;
  onClearRecipient: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>, open: boolean) => void;
}) {
  return (
    <>
      <div>
        <AppSelect
          label="Gespeicherte Veranstaltung bearbeiten"
          value={draft.id ?? ''}
          disabled={busy}
          onChange={(event) => {
            const id = event.target.value;
            if (id) onResume(id);
            else onReset();
          }}
        >
          <option value="">Keine gespeicherte Veranstaltung ausgewählt</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name}
            </option>
          ))}
        </AppSelect>
      </div>
      {draft.status !== 'archived' && (
        <form
          className="nb-app-stack"
          onSubmit={(event) => {
            const nativeEvent = event.nativeEvent;
            const submitter =
              nativeEvent instanceof SubmitEvent ? nativeEvent.submitter : null;
            onSubmit(
              event,
              submitter instanceof HTMLButtonElement &&
                submitter.value === 'open',
            );
          }}
          noValidate={false}
        >
          <fieldset
            className="nb-event-setup-fields nb-app-stack"
            disabled={busy}
          >
            <section id="event-setup-event" className="nb-app-anchor">
              <AppSection appearance="card" title="Veranstaltung">
                <AppTextInput
                  required
                  label="Name"
                  name="event-name"
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      name: event.target.value,
                      slug:
                        !current.id &&
                        (!current.slug ||
                          current.slug === slugify(current.name))
                          ? slugify(event.target.value)
                          : current.slug,
                    }))
                  }
                />
                <AppTextInput
                  required
                  label="Link-Kürzel"
                  name="event-slug"
                  pattern={'[a-z0-9]+(?:\\x2d[a-z0-9]+)*'}
                  title="Nur Kleinbuchstaben, Zahlen und Bindestriche verwenden."
                  value={draft.slug}
                  hint="Zum Beispiel: rallye-2027"
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      slug: event.target.value.toLowerCase(),
                    }))
                  }
                />
                <AppTextInput
                  required
                  type="date"
                  label="Beginn"
                  name="starts-on"
                  value={draft.startsOn}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      startsOn: event.target.value,
                    }))
                  }
                />
                <AppTextInput
                  required
                  type="date"
                  label="Ende"
                  name="ends-on"
                  min={draft.startsOn || undefined}
                  value={draft.endsOn}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      endsOn: event.target.value,
                    }))
                  }
                />
              </AppSection>
            </section>
            <RegistrationWindowFields
              draft={draft}
              setDraft={setDraft}
              busy={busy}
            />
            <EventLanguageFields
              draft={draft}
              setDraft={setDraft}
              onNavigate={onNavigate}
              termsAnchor="#event-setup-terms"
            />
            <section id="event-setup-classes" className="nb-app-anchor">
              <AppSection appearance="card" title="Klassen und Startgeld">
                <EventSetupClasses
                  key={draft.id ?? 'new'}
                  draft={draft}
                  setDraft={setDraft}
                  busy={busy}
                />

                <AppButton
                  type="button"
                  tone="secondary"
                  disabled={busy}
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
              </AppSection>
            </section>
            {!draft.id && (
              <section id="event-setup-terms" className="nb-app-anchor">
                <AppSection appearance="card" title="Teilnahmebedingungen">
                  <AppTextarea
                    label="Text der Bedingungen"
                    rows={7}
                    value={draft.terms}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        terms: event.target.value,
                      }))
                    }
                    hint="Dieser Text ist die deutsche Fassung. Für einen Entwurf optional. Vor dem Öffnen braucht jede angebotene Sprache eigene Teilnahmebedingungen; weitere Fassungen trägst du nach dem Speichern im Nennformular ein."
                  />
                </AppSection>
              </section>
            )}
            <EventOrganizerFields
              draft={draft}
              setDraft={setDraft}
              busy={busy}
              onClearRecipient={onClearRecipient}
              paymentSettings={
                draft.id ? (
                  <EventPaymentSettings key={draft.id} eventId={draft.id} />
                ) : (
                  <AppSection
                    appearance="card"
                    title="Zahlungsarten und Erstattung"
                  >
                    <p>
                      Speichere die Veranstaltung zuerst als Entwurf, dann legst
                      du hier Zahlungsarten und die Erstattungsregel fest.
                    </p>
                  </AppSection>
                )
              }
            />
            <div
              id="event-setup-actions"
              className="nb-app-inline nb-app-actions nb-app-anchor"
            >
              <AppButton type="submit" tone="secondary" disabled={busy}>
                {draft.status && draft.status !== 'draft'
                  ? 'Änderungen speichern'
                  : 'Entwurf speichern'}
              </AppButton>
              <AppButton
                type="submit"
                name="setup-action"
                value="open"
                tone="primary"
                disabled={
                  busy ||
                  draft.status === 'completed' ||
                  draft.status === 'open'
                }
              >
                {draft.status === 'closed'
                  ? 'Speichern und Nennung wieder öffnen'
                  : 'Speichern und Nennung öffnen'}
              </AppButton>
            </div>
          </fieldset>
        </form>
      )}
      {draft.id && (
        <EventLifecycle
          key={draft.id}
          eventId={draft.id}
          eventName={draft.name}
          endsOn={draft.endsOn}
          onOpenPayments={
            onNavigate ? () => onNavigate('payments', draft.id) : undefined
          }
          onExport={
            onNavigate ? () => onNavigate('exports', draft.id) : undefined
          }
          onDeleted={onDeleted}
          onNewEvent={onReset}
          status={draft.status ?? 'draft'}
          disabled={busy}
          onChanged={(event) => {
            setDraft((current) => ({
              ...current,
              name: event.name,
              status: event.status,
            }));
            onEventChanged?.(event);
          }}
        />
      )}
    </>
  );
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
