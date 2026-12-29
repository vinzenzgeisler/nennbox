// @vitest-environment jsdom
import { act, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@nennbox/ui';
import { expect, it, vi } from 'vitest';
import { SettingsViews } from './SettingsViews.js';

vi.mock('../team/AccountSettings.js', () => ({
  AccountSettings: ({ children }: { children: ReactNode }) => {
    const [section, setSection] = useState('overview');
    return (
      <>
        <Button onClick={() => setSection('club')}>Vereinsdaten</Button>
        <p>{section}</p>
        {children}
      </>
    );
  },
}));
vi.mock('../registration/RegistrationFormSettings.js', () => ({
  RegistrationFormSettings: ({ eventId }: { eventId: string }) => {
    const [initialEvent] = useState(eventId);
    return <output>{initialEvent}</output>;
  },
}));
vi.mock('../modules/AdminModules.js', () => ({ AdminModules: () => null }));
vi.mock('../event-documents/EventDocumentSettings.js', () => ({
  EventDocumentSettings: () => null,
}));
vi.mock('../registration/RegistrationConsentSettings.js', () => ({
  RegistrationConsentSettings: () => null,
}));
vi.mock('../event-setup/EventSetup.js', () => ({
  EventSetup: ({
    onNavigate,
  }: {
    onNavigate?: (target: string, eventId?: string) => void;
  }) => (
    <>
      <Button onClick={() => onNavigate?.('exports', 'selected-event')}>
        Open exports
      </Button>
      <Button onClick={() => onNavigate?.('payments', 'selected-event')}>
        Open payments
      </Button>
    </>
  ),
}));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it('keeps the selected settings section when initial events arrive, while resetting event editors', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (eventId: string) =>
    act(() =>
      root.render(
        <SettingsViews
          view="account"
          eventId={eventId}
          navigate={vi.fn()}
          canManageModules={false}
          onNewEvent={vi.fn()}
          onCreated={vi.fn()}
          onDocumentsSaved={vi.fn()}
        />,
      ),
    );
  try {
    render('');
    act(() => host.querySelector('button')!.click());
    expect(host.querySelector('p')!.textContent).toBe('club');
    render('loaded-event');
    expect(host.querySelector('p')!.textContent).toBe('club');
    expect(host.querySelector('output')!.textContent).toBe('loaded-event');
  } finally {
    act(() => root.unmount());
  }
});

it.each(['exports', 'payments'])(
  'selects the event being edited before opening %s',
  (target) => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const calls: string[] = [];
    try {
      act(() =>
        root.render(
          <SettingsViews
            view="setup"
            eventId="previous-shell-event"
            navigate={(id) => calls.push('navigate:' + id)}
            onEventChange={(id) => calls.push('select:' + id)}
            canManageModules={false}
            onNewEvent={vi.fn()}
            onCreated={vi.fn()}
            onDocumentsSaved={vi.fn()}
          />,
        ),
      );
      act(() =>
        Array.from(host.querySelectorAll('button'))
          .find((button) => button.textContent === 'Open ' + target)!
          .click(),
      );
      expect(calls).toEqual(['select:selected-event', 'navigate:' + target]);
    } finally {
      act(() => root.unmount());
    }
  },
);
