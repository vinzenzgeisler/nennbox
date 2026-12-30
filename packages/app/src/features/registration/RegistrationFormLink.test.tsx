// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { RegistrationFormLink } from './RegistrationFormLink.js';
const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;
afterEach(() => {
  if (root) act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('offers only the protected preview for every non-public status, in German and English', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(host);
  for (const [locale, label] of [
    ['de-DE', 'Formular-Vorschau'],
    ['en-GB', 'Form preview'],
  ]) {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(locale!);
    for (const status of ['draft', 'closed', 'completed', 'archived']) {
      act(() =>
        root.render(
          <RegistrationFormLink event={{ slug: 'race one', status }} />,
        ),
      );
      const link = host.querySelector('a')!;
      expect(link.textContent).toBe(label);
      expect(link.getAttribute('href')).toBe(
        '/app/events/race%20one/settings/form/preview',
      );
      expect(link.rel).toContain('noopener');
      expect(link.target).toBe('_blank');
    }
  }
  act(() => root.render(<RegistrationFormLink />));
  expect(host.querySelector('a')).toBeNull();
});
