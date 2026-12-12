// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverPortal } from './DriverPortal.js';

afterEach(() => vi.unstubAllGlobals());

it.each([true, false])(
  'scopes phone styles and renders a usable access form: %s',
  async (matches) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    );
    history.replaceState(null, '', '/events/test/my-entry');
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<DriverPortal eventSlug="test" />));
      expect(
        container.querySelector('.driver-portal')!.hasAttribute('data-compact'),
      ).toBe(matches);
      const input = container.querySelector<HTMLInputElement>(
        '.driver-portal-access input',
      )!;
      expect(input.type).toBe('email');
      expect(input.autocomplete).toBe('email');
      expect(input.required).toBe(true);
      expect(
        container.querySelector('.driver-portal-access button[type=submit]'),
      ).toBeTruthy();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
