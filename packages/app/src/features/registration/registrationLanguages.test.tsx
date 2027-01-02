// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defaultRegistrationFormConfig,
  standardRegistrationForm,
  type ParticipantLocale,
  type RegistrationDraft,
} from '@nennbox/contracts';
import { Registration } from './Registration.js';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const fetcher = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetcher);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  fetcher.mockReset();
  vi.unstubAllGlobals();
});
async function mount(
  languages: ParticipantLocale[] | undefined,
  defaultLocale: string,
  initialDraft?: RegistrationDraft,
  memoryImported = false,
) {
  fetcher.mockResolvedValue(
    new Response(
      JSON.stringify({
        organization: { name: 'Language Club', contactEmail: null },
        event: {
          id: 'languages',
          slug: 'languages',
          name: 'Language Rally',
          startsOn: '2030-06-01',
          registrationClosesAt: null,
          languages,
        },
        form: standardRegistrationForm,
        currency: 'EUR',
        classes: [
          { id: 'class', name: 'Touring', code: 'T', passengerMode: 'none' },
        ],
        pricing: [],
        consents: ['de', 'en'].map((language) => ({
          key: 'participation',
          version: '1',
          language,
          text: language,
          hash: language,
        })),
        registrationSettings: {
          minimumAge: null,
          guardianRequiredBelowAge: 18,
          maximumClassesPerGroup: 8,
          sharedContactEmail: 'allowed',
        },
        registrationFormConfig: defaultRegistrationFormConfig,
      }),
    ),
  );
  await act(async () =>
    root.render(
      <Registration
        organizationId="club"
        eventSlug="languages"
        defaultLocale={defaultLocale}
        memoryImported={memoryImported}
        {...(initialDraft ? { initialDraft } : {})}
      />,
    ),
  );
}
const choices = () =>
  [...host.querySelectorAll('.registration-language button')].map(
    (button) => button.textContent,
  );

it.each([
  {
    languages: ['de'] as ParticipantLocale[],
    browser: 'en-GB',
    active: 'Deutsch',
    choices: ['DE'],
  },
  {
    languages: ['en'] as ParticipantLocale[],
    browser: 'de-DE',
    active: 'English',
    choices: ['EN'],
  },
  {
    languages: ['en', 'de'] as ParticipantLocale[],
    browser: 'en-GB',
    active: 'English',
    choices: ['EN', 'DE'],
  },
  {
    languages: ['cs', 'de', 'pl'] as ParticipantLocale[],
    browser: 'en-GB',
    active: 'Deutsch',
    choices: ['DE'],
  },
  {
    languages: undefined,
    browser: 'de-DE',
    active: 'Deutsch',
    choices: ['DE', 'EN'],
  },
  {
    languages: undefined,
    browser: 'en-GB',
    active: 'English',
    choices: ['DE', 'EN'],
  },
])(
  'uses only offered, supported languages: $languages / $browser',
  async (entry) => {
    await mount(entry.languages, entry.browser);
    expect(choices()).toEqual(entry.choices);
    expect(
      host.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label'),
    ).toBe(entry.active);
    expect(host.querySelector('form')).not.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

it('keeps entered data while switching between offered DE/EN languages', async () => {
  await mount(['de', 'en'], 'de');
  await act(async () => {
    const select = host.querySelector('select')!;
    select.value = 'class';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  const firstName = host.querySelector<HTMLInputElement>(
    '[aria-label="Vorname"]',
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(firstName, 'Alice');
    firstName.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[aria-label="English"]')!.click(),
  );
  expect(
    host.querySelector<HTMLInputElement>('[aria-label="First name"]')?.value,
  ).toBe('Alice');
  expect(choices()).toEqual(['DE', 'EN']);
});

it.each([['cs'], ['pl'], ['cs', 'pl']] as ParticipantLocale[][])(
  'does not open an incomplete participant form for %j',
  async (...languages) => {
    await mount(languages, 'de');
    expect(host.querySelector('form')).toBeNull();
    expect(choices()).toEqual([]);
    expect(host.textContent).toContain('Formular nicht verfügbar');
  },
);

it.each(['cs', 'pl'])(
  'does not relabel a prepared %s draft as an English form',
  async (language) => {
    await mount(['de', 'en', 'cs', 'pl'], language, {
      firstName: 'Prepared',
      vehicles: [],
      accepted: {},
    } as unknown as RegistrationDraft);
    expect(host.querySelector('form')).toBeNull();
    expect(choices()).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

it('does not relabel a resumed draft when its language was removed after resume', async () => {
  await mount(['en'], 'de', {
    firstName: 'Saved',
    vehicles: [],
    accepted: {},
  } as unknown as RegistrationDraft);
  expect(host.querySelector('form')).toBeNull();
  expect(host.textContent).toContain('Formular nicht verfügbar');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('allows a fresh memory import in an offered language without treating it as resumed consent', async () => {
  await mount(
    ['en'],
    'de',
    {
      firstName: 'Saved',
      vehicles: [],
      accepted: {},
    } as unknown as RegistrationDraft,
    true,
  );
  expect(host.querySelector('form')).not.toBeNull();
  expect(choices()).toEqual(['EN']);
  expect(
    host.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label'),
  ).toBe('English');
});
