import { AdminWorkflow } from '../workflow/AdminWorkflow.js';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import './event-setup.css';
import {
  AppButton,
  AppView,
  AppSection,
  AppSettingsLayout,
  useCompactTouch,
  AppNotice,
  AppEmptyState,
} from '@nennbox/ui';
import type { SetupEvent } from './eventSetupApi.js';
import { EventSetupPreview } from './EventSetupPreview.js';
import { loadRecipient } from './eventRecipientApi.js';
import { setupError } from './eventSetupState.js';
import { useEventSetup } from './useEventSetup.js';
import { EventSetupForm } from './EventSetupForm.js';
import { DriverPortalSettings } from './DriverPortalSettings.js';
import { NumberAndWaitlistSettings } from './NumberAndWaitlistSettings.js';
import { validateDraft } from './validateDraft.js';
import { RecipientRemovalDialog } from './RecipientRemovalDialog.js';
import {
  EventSetupNavigation,
  setupParent,
  setupSections as sections,
  type SetupView,
} from './EventSetupNavigation.js';
import { scrollToSection } from './scrollToSection.js';

export function EventSetup({
  onCreated,
  onDeleted,
  eventId = '',
  onNewEvent,
  initialView = 'event',
  onNavigate,
  canManageModules = false,
}: {
  onDeleted?: ((id: string) => void) | undefined;
  onCreated: (event: SetupEvent) => void;
  eventId?: string;
  onNewEvent?: (templateId?: string) => void;
  initialView?: SetupView;
  onNavigate?: ((id: string, eventId?: string) => void) | undefined;
  canManageModules?: boolean;
}) {
  const setup = useEventSetup(onCreated);
  const [pendingSave, setPendingSave] = useState<{
    form: HTMLFormElement;
    open: boolean;
  } | null>(null);
  const [view, setView] = useState<SetupView>(initialView);
  const target = useRef('');
  const [activeId, setActiveId] = useState(
    sections.find((section) => section.view === initialView)!.id,
  );
  const navRef = useRef<HTMLElement>(null);
  const compact = useCompactTouch();
  useEffect(() => {
    if (target.current) scrollToSection(target.current);
    target.current = '';
    const revealActive = () => {
      const nav = navRef.current;
      const active = nav?.querySelector<HTMLElement>('a[aria-current="true"]');
      if (nav && active && view !== 'event')
        nav.scrollLeft +=
          active.getBoundingClientRect().left -
          nav.getBoundingClientRect().left -
          8;
    };
    revealActive();
    window.addEventListener('resize', revealActive);
    return () => window.removeEventListener('resize', revealActive);
  }, [view, compact]);
  const { refreshEvents, setDraft, resume, setMessage } = setup;
  const draftId = useRef('');
  useEffect(() => {
    draftId.current = setup.draft.id ?? '';
  });
  useEffect(() => {
    // A freshly saved event is selected by the shell; reloading it would
    // clear the saved confirmation and the public link.
    if (eventId && eventId !== draftId.current)
      void resume(eventId).catch((error: unknown) =>
        setMessage(
          setupError(
            error instanceof Error
              ? error.message
              : 'Entwurf konnte nicht geladen werden.',
          ),
        ),
      );
  }, [eventId, resume, setMessage]);
  useEffect(() => {
    void refreshEvents().catch(() => undefined);
    void loadRecipient()
      .then(({ recipient }) => {
        if (!recipient) return;
        setDraft((current) =>
          current.accountName || current.iban
            ? current
            : {
                ...current,
                accountName: recipient.accountName,
                recipientAddress: recipient.address ?? '',
                iban: recipient.iban,
                bic: recipient.bic ?? '',
              },
        );
      })
      .catch(() => undefined);
  }, [refreshEvents, setDraft]);

  const archived = setup.draft.status === 'archived';
  const startNewEvent = () => (onNewEvent ?? setup.reset)(setup.draft.id);
  const submit = (event: FormEvent<HTMLFormElement>, open: boolean) => {
    event.preventDefault();
    if (archived) return;
    if (!validateDraft(event.currentTarget, setup.setMessage)) return;
    if (setup.draft.recipientRemoval) {
      setPendingSave({ form: event.currentTarget, open });
      return;
    }
    void setup.save(event.currentTarget, open);
  };

  return (
    <section aria-label="Veranstaltung einrichten">
      <AppView>
        <AppSettingsLayout
          navigation={
            <EventSetupNavigation
              navRef={navRef}
              parent={setupParent(initialView)}
              activeId={activeId}
              archived={archived}
              hasDraft={Boolean(setup.draft.id)}
              canManageModules={canManageModules}
              onSection={(id) => {
                const section = sections.find((item) => item.id === id)!;
                setActiveId(id);
                if (section.view === view) {
                  scrollToSection(id);
                  return;
                }
                target.current = id;
                setView(section.view);
              }}
              onParent={(id) => {
                if (id !== setupParent(initialView))
                  return onNavigate?.('account:' + id);
                const first = id === 'workflow' ? 'workflow' : 'event';
                setActiveId(sections.find((item) => item.view === first)!.id);
                setView(first);
                scrollToSection(undefined);
              }}
            />
          }
          aside={
            view === 'event' && !archived ? (
              <>
                <AppSection appearance="card" title="Vor dem Öffnen">
                  <p>
                    Mindestens eine offene Klasse braucht ein Startgeld.
                    Hinterlege veröffentlichte Teilnahmebedingungen, bevor du
                    die Nennung freischaltest.
                  </p>
                  <p>
                    Das Startgeld dokumentiert den Preis; es löst keine
                    Online-Zahlung aus.
                  </p>
                </AppSection>
                <EventSetupPreview draft={setup.draft} />
              </>
            ) : undefined
          }
        >
          <div className="nb-app-stack">
            <div
              className="nb-app-stack"
              hidden={view !== 'event' && !archived}
            >
              <div className="nb-event-setup-head">
                <p>
                  Veranstaltungsdaten und Klassen einrichten. Formularfelder,
                  Unterlagen und Teilnahmebedingungen findest du unter
                  Einstellungen → Nennformular. Vor dem Öffnen prüfen wir die
                  Pflichtangaben.
                </p>
                <AppButton
                  type="button"
                  tone="secondary"
                  disabled={setup.busy}
                  onClick={startNewEvent}
                >
                  Neue Veranstaltung einrichten
                </AppButton>
              </div>
              <EventSetupForm
                onNavigate={onNavigate}
                draft={setup.draft}
                setDraft={setup.setDraft}
                events={setup.events}
                busy={setup.busy}
                onResume={(id) =>
                  void setup.resume(id).catch((error: unknown) => {
                    setup.setMessage(
                      setupError(
                        error instanceof Error
                          ? error.message
                          : 'Entwurf konnte nicht geladen werden.',
                      ),
                    );
                  })
                }
                onReset={startNewEvent}
                onEventChanged={onCreated}
                onDeleted={() => {
                  if (setup.draft.id) onDeleted?.(setup.draft.id);
                  setup.reset();
                  void setup.refreshEvents();
                }}
                onClearRecipient={setup.clearRecipient}
                onSubmit={submit}
              />
              {setup.message && (
                <AppNotice tone={setup.message.tone}>
                  {setup.message.text}
                </AppNotice>
              )}
              {setup.link && (
                <p className="nb-app-wrap">
                  Öffentliche Nennung:{' '}
                  <a href={setup.link} target="_blank" rel="noreferrer">
                    {setup.link}
                  </a>
                </p>
              )}
            </div>
            {view === 'workflow' && !archived && setup.draft.id && (
              <section id="event-setup-workflow">
                <AppSection appearance="card" title="Nennungsablauf">
                  <AdminWorkflow
                    eventId={setup.draft.id}
                    events={setup.events}
                  />
                </AppSection>
              </section>
            )}
            {view === 'portal' && !archived && (
              <section id="event-setup-driver-portal">
                {setup.draft.id ? (
                  <DriverPortalSettings
                    key={setup.draft.id}
                    eventId={setup.draft.id}
                    slug={setup.draft.slug}
                  />
                ) : (
                  <AppEmptyState
                    title="Fahrer-Portal"
                    description="Speichere die Veranstaltung zuerst als Entwurf, dann legst du die korrigierbaren Felder fest."
                  />
                )}
              </section>
            )}
            {view === 'numbers' && !archived && (
              <section id="event-setup-numbers">
                {setup.draft.id ? (
                  <NumberAndWaitlistSettings
                    key={setup.draft.id}
                    eventId={setup.draft.id}
                  />
                ) : (
                  <AppEmptyState
                    title="Startnummern & Warteliste"
                    description="Speichere die Veranstaltung zuerst als Entwurf, dann legst du hier Nummernbereiche und die Warteliste fest."
                  />
                )}
              </section>
            )}
          </div>
        </AppSettingsLayout>
      </AppView>
      <RecipientRemovalDialog
        open={pendingSave !== null}
        onCancel={() => setPendingSave(null)}
        onConfirm={() => {
          const pending = pendingSave;
          setPendingSave(null);
          if (pending) void setup.save(pending.form, pending.open);
        }}
      />
    </section>
  );
}
