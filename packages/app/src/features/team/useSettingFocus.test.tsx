// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AppTextInput, Disclosure } from '@nennbox/ui';
import { useSettingFocus } from './useSettingFocus.js';

afterEach(() => vi.unstubAllGlobals());
it('reveals every collapsed ancestor before focusing a searched field', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  function View() {
    const host = useRef<HTMLDivElement>(null);
    useSettingFocus(host, 'Telefon', 'registration');
    return (
      <div ref={host}>
        <Disclosure label="Weitere Angaben">
          <Disclosure label="Kontakt">
            <AppTextInput label="Telefon" />
          </Disclosure>
        </Disclosure>
      </div>
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<View />));
  expect(
    [...host.querySelectorAll('details')].every((details) => details.open),
  ).toBe(true);
  expect(document.activeElement).toBe(host.querySelector('input'));
  act(() => root.unmount());
  host.remove();
});
