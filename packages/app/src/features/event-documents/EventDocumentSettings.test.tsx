// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { EventDocumentSettings } from './EventDocumentSettings.js';
import { useEventDocumentSettings } from './useEventDocumentSettings.js';

vi.mock('./useEventDocumentSettings.js', () => ({
  useEventDocumentSettings: vi.fn(),
}));

it('keeps each document and its controls in a named card and preserves save and busy states', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const settings = {
    eventId: 'event',
    state: 'ready' as const,
    message: '',
    errors: ['' as const, '' as const],
    saving: false,
    saved: false,
    valid: true,
    setTypes: vi.fn(),
    save: vi.fn(),
    types: [
      {
        key: 'license',
        name: 'Lizenz',
        hint: 'Gut lesbar',
        required: true,
        active: true,
        saved: true,
      },
      {
        key: 'insurance',
        name: 'Versicherung',
        hint: '',
        required: false,
        active: false,
        saved: true,
      },
    ],
  };
  vi.mocked(useEventDocumentSettings).mockReturnValue(settings);
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(<EventDocumentSettings eventId="event" />),
    );
    expect(host.querySelectorAll('.nb-app-view')).toHaveLength(1);
    const cards = [...host.querySelectorAll('.nb-app-section-card')];
    expect(cards.every((card) => card.getAttribute('role') === 'group')).toBe(
      true,
    );
    expect(cards.map((card) => card.querySelector('h2')?.textContent)).toEqual([
      'Unterlage 1',
      'Unterlage 2',
    ]);
    expect(cards.map((card) => card.querySelector('input')?.value)).toEqual([
      'Lizenz',
      'Versicherung',
    ]);
    expect(
      cards.every(
        (card) => card.querySelectorAll('input[type="checkbox"]').length === 2,
      ),
    ).toBe(true);
    const save = host.querySelector<HTMLButtonElement>(
      '.nb-app-actions button',
    )!;
    await act(async () => save.click());
    expect(settings.save).toHaveBeenCalledOnce();
    vi.mocked(useEventDocumentSettings).mockReturnValue({
      ...settings,
      saving: true,
    });
    await act(async () =>
      root.render(<EventDocumentSettings eventId="event" />),
    );
    expect(
      [...host.querySelectorAll('input, textarea, button')].every(
        (control) => (control as HTMLInputElement).disabled,
      ),
    ).toBe(true);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});
