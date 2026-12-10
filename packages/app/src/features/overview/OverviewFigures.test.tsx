// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { EventOverview } from '@nennbox/contracts';
import { OverviewFigures } from './OverviewFigures.js';
import { OverviewPhase } from './OverviewPhase.js';
import { overviewFixture } from './overviewFixture.js';

afterEach(() => vi.unstubAllGlobals());

function render(overview: EventOverview, extra: Record<string, unknown> = {}) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const onOpenEntries = vi.fn();
  act(() =>
    root.render(
      <OverviewFigures
        overview={overview}
        eventId="event"
        onOpenEntries={onOpenEntries}
        {...extra}
      />,
    ),
  );
  return { host, root, onOpenEntries };
}
const buttons = (host: HTMLElement) =>
  [...host.querySelectorAll('button')].map((b) => b.textContent);

it('shows the setup checklist with progress instead of empty figures while preparing', () => {
  const onOpenSettings = vi.fn();
  const { host, root } = render(
    overviewFixture({
      phase: { key: 'preparation', milestone: null },
      setup: [
        { key: 'basics', done: true },
        { key: 'classes', done: false },
        { key: 'payments', done: false },
        { key: 'legal', done: true },
      ],
    }),
    { onOpenSettings },
  );
  try {
    expect(host.textContent).toContain('2 von 4 erledigt');
    expect(host.textContent).toContain('Klassen mit Preisen');
    expect(host.querySelector('[role="meter"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Eingegangen');
    act(() => host.querySelector('button')!.click());
    expect(onOpenSettings).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
  }
});

it('shows capacity, money, documents and the trend while registration is open', () => {
  const { host, root } = render(
    overviewFixture({
      statuses: { pending: 6, accepted: 4 },
      classes: [
        {
          classId: 'a',
          name: 'GT',
          occupied: 5,
          capacity: 20,
          waitlisted: 0,
          revenueCents: 0,
        },
        {
          classId: 'b',
          name: 'Tour',
          occupied: 5,
          capacity: 10,
          waitlisted: 0,
          revenueCents: 0,
        },
      ],
      money: {
        invoicedCents: 100000,
        receivedCents: 40000,
        openCents: 60000,
        currency: 'EUR',
      },
      openPayments: { count: 3, amountCents: 60000, currency: 'EUR' },
      documents: { total: 10, complete: 7 },
      registrationTrend: [
        { date: '2027-03-01', count: 2 },
        { date: '2027-03-02', count: 3 },
      ],
    }),
  );
  try {
    expect(host.textContent).toContain('von 30 Plätzen');
    expect(host.textContent).toContain('70 %');
    expect(host.textContent).toContain('7 von 10 Nennungen');
    expect(host.textContent).toContain('3 Rechnungen');
    expect(host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      'Nennungseingang: 5 Nennungen in den letzten 2 Tagen',
    );
  } finally {
    act(() => root.unmount());
  }
});

it('shows "x von y" start readiness with a rest list only where one can be opened', () => {
  const { host, root, onOpenEntries } = render(
    overviewFixture({
      phase: { key: 'registration-closed', milestone: null },
      readiness: {
        holdingPlace: 12,
        accepted: 10,
        paid: 7,
        documentsComplete: 10,
        startNumbered: 4,
        waiverReceived: 0,
      },
    }),
  );
  try {
    expect(host.textContent).toContain('Zugelassen10 von 12');
    expect(host.textContent).toContain('Bezahlt7 von 10');
    // Complete rows and rows the list cannot filter for get no jump.
    expect(buttons(host)).toEqual(['Restliste']);
    act(() => host.querySelector('button')!.click());
    expect(onOpenEntries).toHaveBeenCalledWith({
      paymentStatus: 'outstanding',
    });
  } finally {
    act(() => root.unmount());
  }
});

it('shows open posts, refunds and the deletion deadline in the wrap-up', () => {
  const { host, root } = render(
    overviewFixture({
      phase: { key: 'completion', milestone: null },
      openPayments: { count: 2, amountCents: 5000, currency: 'EUR' },
      closing: { refundsOpenCount: 1, participantDeleteOn: '2028-06-11' },
    }),
    { onOpenSettings: vi.fn() },
  );
  try {
    expect(host.textContent).toContain('Offene Posten');
    expect(host.textContent).toContain('Erstattungen offen');
    expect(host.textContent).toContain('11. Juni 2028');
    expect(buttons(host)).toContain(
      'Veranstaltung abschließen oder archivieren',
    );
  } finally {
    act(() => root.unmount());
  }
});

it('does not offer to close an archived event', () => {
  const { host, root } = render(
    overviewFixture({ phase: { key: 'archived', milestone: null } }),
    { onOpenSettings: vi.fn() },
  );
  try {
    expect(host.textContent).toContain('archiviert');
    expect(buttons(host)).not.toContain(
      'Veranstaltung abschließen oder archivieren',
    );
  } finally {
    act(() => root.unmount());
  }
});

it('words the phase bar with the next milestone', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <OverviewPhase
        phase={{
          key: 'registration-open',
          milestone: {
            kind: 'registration-closes',
            on: '2027-03-12',
            days: 12,
          },
        }}
      />,
    ),
  );
  try {
    expect(host.querySelector('[aria-current="step"]')?.textContent).toBe(
      'Nennung offen',
    );
    expect(host.textContent).toContain('Nennschluss in 12 Tagen');
  } finally {
    act(() => root.unmount());
  }
});
