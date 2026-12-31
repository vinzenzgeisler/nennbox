// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultRegistrationFormConfig,
  standardRegistrationForm,
} from '@nennbox/contracts';
import { Registration } from './Registration.js';
import { createRegistrationActions } from './RegistrationActions.js';
import type { RegistrationModel } from './RegistrationModel.js';
const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
it('renders the real draft form, banner, languages and disabled final submit without any mutation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        organization: { name: 'Preview Club', contactEmail: null },
        event: {
          id: 'draft',
          slug: 'draft',
          name: 'Draft Rally',
          startsOn: '2027-06-01',
          registrationClosesAt: null,
        },
        form: standardRegistrationForm,
        currency: 'EUR',
        classes: [],
        pricing: [],
        consents: [],
        registrationSettings: {
          minimumAge: null,
          guardianRequiredBelowAge: 18,
          maximumClassesPerGroup: 8,
          sharedContactEmail: 'allowed',
        },
        registrationFormConfig: {
          ...defaultRegistrationFormConfig,
          customFields: [
            {
              key: 'photo',
              type: 'file',
              label: { de: 'Bildnachweis', en: 'Photo proof' },
              required: false,
            },
          ],
        },
      }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <Registration
        organizationId=""
        eventSlug="draft"
        defaultLocale="de"
        preview
      />,
    ),
  );
  expect(host.textContent).toContain(
    'Vorschau – nichts wird gespeichert oder versendet',
  );
  expect(host.textContent).toContain('Draft Rally');
  expect(
    host.querySelector('.nb-reg-notice.is-warning')?.getAttribute('role'),
  ).toBe('status');
  expect(host.textContent).not.toContain('Nennung geöffnet');
  expect(host.querySelector('.registration-draft-action')).toBeNull();
  expect(host.textContent).not.toContain('Zwischenspeichern');
  let uploadSeen = false;
  for (let i = 0; i < 10; i++) {
    const next = host.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )!;
    if (next.disabled) break;
    await act(async () =>
      host
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    for (const upload of host.querySelectorAll<HTMLInputElement>(
      'input[type="file"]',
    )) {
      uploadSeen = true;
      expect(upload.disabled).toBe(true);
    }
  }
  expect(uploadSeen).toBe(true);
  expect(
    host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled,
  ).toBe(true);
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>('button[aria-label="English"]')!
      .click(),
  );
  expect(host.textContent).toContain('Preview – nothing is saved or sent');
  expect(host.textContent).not.toContain('Save for later');
  expect(host.querySelector('.registration-draft-action')).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]?.[0]).toBe(
    '/admin/events/by-slug/draft/registration-preview',
  );
});
it('blocks final submission, draft mail and file upload even if actions are invoked directly', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const model = {
    preview: true,
    step: 0,
    steps: [{}],
    setStep: vi.fn(),
  } as unknown as RegistrationModel;
  const actions = createRegistrationActions(model, 'org', 'draft');
  await actions.submit({ preventDefault() {} } as never);
  await actions.saveDraft();
  await actions.uploadCustomField('photo', new File(['x'], 'photo.png'));
  expect(fetcher).not.toHaveBeenCalled();
});
