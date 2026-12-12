// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MessageCampaignRecord } from '@nennbox/contracts';
import { MessageComposer } from './MessageComposer.js';
import { MessageActions } from './MessageActions.js';
import { MobileOutbox } from './MobileOutbox.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
function media(matches: boolean) {
  window.matchMedia = ((query: string) => ({
    matches,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
  media(true);
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(node));
}
const actions = (over = {}) => ({
  busy: false,
  uploading: false,
  canSend: true,
  verificationUnavailable: false,
  paymentUnavailable: true,
  onDiscard: vi.fn(),
  onSend: vi.fn(),
  onResendVerification: vi.fn(),
  onRemindPayments: vi.fn(),
  ...over,
});

it('puts "Nachricht senden" in the bottom bar and the rest into the sheet', () => {
  const props = actions();
  mount(<MessageActions {...props} />);
  const bar = host.querySelector('.nb-detail-action-bar')!;
  const buttons = [...bar.querySelectorAll('button')];
  expect(buttons.map((button) => button.textContent)).toEqual([
    'Nachricht senden',
    'Weitere Aktionen',
  ]);
  act(() => buttons[0]!.click());
  expect(props.onSend).toHaveBeenCalledTimes(1);
  act(() => buttons[1]!.click());
  const options = [
    ...document.querySelectorAll<HTMLButtonElement>('.nb-sheet-option'),
  ];
  expect(options.map((option) => option.textContent)).toEqual([
    'Entwurf verwerfen',
    'Verifizierung erneut senden',
    'Offene Zahlungen erinnern',
  ]);
  expect(options[2]!.disabled).toBe(true);
  act(() => options[1]!.click());
  expect(props.onResendVerification).toHaveBeenCalledTimes(1);
});

it('keeps the row of four buttons on the page for wide screens', () => {
  media(false);
  mount(<MessageActions {...actions()} />);
  expect(host.querySelector('.nb-detail-action-bar')).toBeNull();
  expect(host.querySelectorAll('button')).toHaveLength(4);
});

it('shows campaigns as rows and offers a resend for a failed one in its sheet', () => {
  const onRetry = vi.fn();
  const campaign = (id: string, status: string) =>
    ({
      id,
      subject: `Betreff ${id}`,
      status,
      sent: 3,
      total: 5,
      failed: status === 'failed' ? 2 : 0,
      createdAt: new Date().toISOString(),
    }) as unknown as MessageCampaignRecord;
  mount(
    <MobileOutbox
      campaigns={[campaign('a', 'sent'), campaign('b', 'failed')]}
      busy={false}
      onRetry={onRetry}
    />,
  );
  const rows = host.querySelectorAll<HTMLButtonElement>('.nb-mrow-main');
  expect(rows).toHaveLength(2);
  expect(rows[0]!.textContent).toContain('Gesendet');
  expect(rows[0]!.textContent).toContain('3/5');
  act(() => rows[0]!.click());
  expect(document.querySelector('.nb-bottom-sheet footer')).toBeNull();
  act(() =>
    document
      .querySelector<HTMLButtonElement>('.nb-bottom-sheet-close')!
      .click(),
  );
  act(() => rows[1]!.click());
  const retry = document.querySelector<HTMLButtonElement>(
    '.nb-bottom-sheet footer button',
  )!;
  expect(retry.textContent).toBe('Fehlgeschlagene erneut senden');
  act(() => retry.click());
  expect(onRetry).toHaveBeenCalledWith('b');
});

it('removes composer filler only on compact touch and retains insertion controls', () => {
  const onText = vi.fn();
  mount(
    <MessageComposer
      eventId="event"
      templates={[]}
      subject=""
      text=""
      attachments={[]}
      onSubject={vi.fn()}
      onText={onText}
      onAttachments={vi.fn()}
    />,
  );
  expect(host.textContent).not.toContain(
    'Vorlage wählen und für diesen Versand anpassen.',
  );
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.startsWith('Platzhalter einfügen'))!
      .click(),
  );
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>('.nb-insert-row button'),
  ];
  expect(buttons).toHaveLength(7);
  act(() => buttons[0]!.click());
  expect(onText).toHaveBeenCalledWith('{{firstName}}');
});
it('keeps desktop composer description and placeholder labels', () => {
  media(false);
  mount(
    <MessageComposer
      eventId="event"
      templates={[]}
      subject=""
      text=""
      attachments={[]}
      onSubject={vi.fn()}
      onText={vi.fn()}
      onAttachments={vi.fn()}
    />,
  );
  expect(host.textContent).toContain(
    'Vorlage wählen und für diesen Versand anpassen.',
  );
  expect(host.textContent).toContain('Vorname einfügen');
  expect(host.querySelector('.nb-insert-row')).toBeNull();
});
