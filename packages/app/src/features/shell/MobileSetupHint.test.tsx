// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MobileSetupHint } from './MobileSetupHint.js';
vi.mock('../../auth.js', () => ({
  adminFetch: vi.fn(),
  signOut: vi.fn(),
  getEmailCodeAuth: vi.fn(() => null),
}));
for (const admin of [true, false]) {
  it(`only offers setup mail to administrators: ${admin}`, () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      act(() => root.render(<MobileSetupHint admin={admin} />));
      expect(host.textContent).toContain(
        admin
          ? 'Am Computer einrichten'
          : 'Dein Verein richtet NENNBOX gerade ein.',
      );
      expect(host.querySelector('input') !== null).toBe(admin);
      expect(host.textContent?.includes('Link an meine E-Mail senden')).toBe(
        admin,
      );
      expect(host.querySelector('nav')).toBeNull();
      expect(host.textContent).toContain('Abmelden');
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });
}
