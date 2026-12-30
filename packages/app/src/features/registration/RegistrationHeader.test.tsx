// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RegistrationHeader } from './RegistrationChrome.js';
import { translations } from './registrationTranslations.js';
import type { RegistrationModel } from './RegistrationModel.js';
it('resets only navigation on a genuine locale change, retaining the current language step otherwise', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const setStep = vi.fn();
  const setLocale = vi.fn();
  const model = {
    locale: 'de',
    contrastColors: { primaryForeground: '#FFFFFF' },
    t: translations.de,
    step: 6,
    setStep,
    setLocale,
    payload: {
      organization: { name: 'Club' },
      event: { name: 'Event', startsOn: '2027-06-12' },
      registrationFormConfig: { branding: {}, welcomeText: '' },
    },
  } as unknown as RegistrationModel;
  try {
    act(() =>
      root.render(
        <RegistrationHeader
          model={model}
          organizationId="club"
          eventSlug="event"
        />,
      ),
    );
    act(() =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Deutsch"]')!
        .click(),
    );
    expect(setStep).not.toHaveBeenCalled();
    expect(setLocale).not.toHaveBeenCalled();
    act(() =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="English"]')!
        .click(),
    );
    expect(setStep).toHaveBeenCalledExactlyOnceWith(0);
    expect(setLocale).toHaveBeenCalledExactlyOnceWith('en');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
