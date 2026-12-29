// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { initialState } from '../event-setup/eventSetupState.js';
import { LiveOnboarding } from './LiveOnboarding.js';
import { loadLiveDraft } from './liveDraft.js';
import { saveLiveDraft } from './saveLiveDraft.js';

vi.mock('./liveDraft.js', () => ({ loadLiveDraft: vi.fn() }));
vi.mock('./saveLiveDraft.js', () => ({ saveLiveDraft: vi.fn() }));
let node: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const created = vi.fn();
const draft = {
  ...initialState().draft,
  name: 'Bergpreis',
  slug: 'bergpreis',
  startsOn: '2027-05-22',
  endsOn: '2027-05-23',
  classes: [
    { name: 'Tourenwagen', code: 'T', fee: '90', vehicleType: 'car' as const },
  ],
};
const click = async (label: string) =>
  act(async () => {
    [...node.querySelectorAll('button')]
      .find((button) => button.textContent === label)!
      .click();
  });
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(loadLiveDraft).mockResolvedValue({
    draft,
    payments: defaultRegistrationFormConfig.payments,
  });
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
describe('live event setup', () => {
  it('keeps the existing draft loader and fields with named steps and one main action', async () => {
    await act(async () =>
      root.render(<LiveOnboarding templateId="previous" onCreated={created} />),
    );
    expect(loadLiveDraft).toHaveBeenCalledWith(
      'previous',
      expect.any(AbortSignal),
    );
    expect(node.querySelector('nav')?.textContent).toBe(
      'VeranstaltungKlassenZahlungPrüfen',
    );
    expect(
      node.querySelector('input[required]')?.closest('label')?.className,
    ).toBe('nb-app-input');
    expect(node.querySelectorAll('.nb-app-btn-primary')).toHaveLength(1);
    await click('Weiter zu Klassen');
    expect(node.querySelector('[aria-current=step]')?.textContent).toBe(
      'Klassen',
    );
    expect(node.querySelector('progress')?.value).toBe(2);
    expect(node.querySelector('[data-done]')?.textContent).toBe(
      '✓Veranstaltung',
    );
    await click('Veranstaltung');
    expect(node.querySelector('input')?.value).toBe('Bergpreis');
    expect(saveLiveDraft).not.toHaveBeenCalled();
  });

  it('saves only on review using the existing backend orchestration', async () => {
    const event = { id: 'new-event' } as Awaited<
      ReturnType<typeof saveLiveDraft>
    >;
    vi.mocked(saveLiveDraft).mockResolvedValue(event);
    await act(async () => root.render(<LiveOnboarding onCreated={created} />));
    await click('Weiter zu Klassen');
    await click('Weiter zur Zahlung');
    await click('Weiter zur Prüfung');
    expect(node.querySelector('progress')?.value).toBe(4);
    expect(node.textContent).toContain('Die Veranstaltung bleibt ein Entwurf');
    expect(saveLiveDraft).not.toHaveBeenCalled();
    await click('Veranstaltung anlegen');
    expect(saveLiveDraft).toHaveBeenCalledWith(
      draft,
      defaultRegistrationFormConfig.payments,
      expect.any(Function),
    );
    expect(created).toHaveBeenCalledWith(event);
  });

  it('retains validation, load failures and cancellation without saving', async () => {
    const cancel = vi.fn();
    vi.mocked(loadLiveDraft).mockResolvedValueOnce({
      draft: initialState().draft,
      payments: defaultRegistrationFormConfig.payments,
    });
    await act(async () =>
      root.render(<LiveOnboarding onCreated={created} onCancel={cancel} />),
    );
    await click('Weiter zu Klassen');
    expect(node.querySelector('[aria-current=step]')?.textContent).toBe(
      'Veranstaltung',
    );
    await click('Abbrechen');
    expect(cancel).toHaveBeenCalledOnce();
    await act(async () => root.render(<div />));
    vi.mocked(loadLiveDraft).mockRejectedValueOnce(new Error('offline'));
    await act(async () => root.render(<LiveOnboarding onCreated={created} />));
    expect(node.querySelector('[role=alert]')?.textContent).toContain(
      'nicht geladen',
    );
    expect(
      node.querySelector<HTMLButtonElement>('.nb-app-btn-primary')?.disabled,
    ).toBe(true);
    expect(saveLiveDraft).not.toHaveBeenCalled();
  });
});
