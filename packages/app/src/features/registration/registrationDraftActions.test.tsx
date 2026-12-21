// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationDraftSchema } from '@nennbox/contracts';
import { createRegistrationDraftActions } from './registrationDraftActions.js';
import { emptyVehicle } from './RegistrationDomain.js';
import type { RegistrationModel } from './RegistrationModel.js';
import { useRegistrationState } from './useRegistrationState.js';

const retainedUpload = {
  objectId: '11111111-1111-4111-8111-111111111111',
  uploadToken: 'r'.repeat(48),
};
function draft() {
  return RegistrationDraftSchema.parse({
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.test',
    dateOfBirth: '',
    guardianName: '',
    guardianEmail: '',
    country: 'GB',
    phone: '+44 12345',
    street: 'Example Street',
    city: 'London',
    vehicles: [
      {
        ...emptyVehicle(),
        make: 'Retained make',
        passengerEnabled: true,
        passengerFirstName: 'Grace',
        spareVehicleEnabled: true,
        spareVehicleMake: 'Spare make',
      },
    ],
    accepted: { 'privacy:1:en': true },
    customAnswers: {
      photo: retainedUpload,
      note: 'Retained answer',
      confirmed: true,
    },
  });
}
function fixture(locale: 'de' | 'en' = 'en') {
  const { vehicles, accepted, customAnswers, ...values } = draft();
  const model = {
    values,
    vehicles,
    accepted,
    customAnswers,
    locale,
    steps: [{ id: 'vehicle' }, { id: 'driver' }, { id: 'review' }],
    formRef: { current: document.createElement('form') },
    setStep: vi.fn(),
    setDraftMessage: vi.fn(),
    setSavingDraft: vi.fn(),
    setCustomAnswers: vi.fn(),
    setUploadedNames: vi.fn(),
  };
  return {
    model,
    actions: createRegistrationDraftActions(
      model as unknown as RegistrationModel,
      'club / one',
      'event / one',
    ),
  };
}
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('registration draft requests', () => {
  it('sends retained answers, upload credentials, consents and vehicles without clearing them', async () => {
    const { model, actions } = fixture();
    const before = structuredClone({
      values: model.values,
      vehicles: model.vehicles,
      accepted: model.accepted,
      customAnswers: model.customAnswers,
    });
    let finish!: (response: Response) => void;
    fetchMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const saving = actions.saveDraft();
    expect(model.setSavingDraft).toHaveBeenLastCalledWith(true);
    expect(model.setDraftMessage).toHaveBeenLastCalledWith('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      '/public/organizations/club%20%2F%20one/events/event%20%2F%20one/registration/drafts',
    );
    expect(options).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      eventSlug: 'event / one',
      language: 'en',
      draft: draft(),
    });
    finish(new Response(null, { status: 202 }));
    await saving;
    expect(model.setSavingDraft.mock.calls).toEqual([[true], [false]]);
    expect({
      values: model.values,
      vehicles: model.vehicles,
      accepted: model.accepted,
      customAnswers: model.customAnswers,
    }).toEqual(before);
    expect(model.setCustomAnswers).not.toHaveBeenCalled();
    expect(model.setUploadedNames).not.toHaveBeenCalled();
    expect(model.setStep).not.toHaveBeenCalled();
  });

  it.each(['de', 'en'] as const)(
    'reports only an accepted request, not confirmed storage or delivery (%s)',
    async (locale) => {
      const now = new Date('2026-12-21T18:45:00Z');
      vi.useFakeTimers();
      vi.setSystemTime(now);
      const { model, actions } = fixture(locale);
      fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
      await actions.saveDraft();
      const time = new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(now);
      expect(model.setDraftMessage).toHaveBeenLastCalledWith(
        (locale === 'de'
          ? 'Entwurfsanfrage übermittelt · '
          : 'Draft request sent · ') + time,
      );
    },
  );

  it.each([
    ['de', 'http'],
    ['en', 'network'],
  ] as const)(
    'retains all entries and offers retry after %s %s failure',
    async (locale, failure) => {
      const { model, actions } = fixture(locale);
      const before = structuredClone(model.customAnswers);
      if (failure === 'http')
        fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
      else fetchMock.mockRejectedValue(new Error('offline'));
      await actions.saveDraft();
      expect(model.setDraftMessage).toHaveBeenLastCalledWith(
        locale === 'de'
          ? 'Der Entwurf konnte nicht gesendet werden. Deine Eingaben bleiben erhalten. Bitte versuche es erneut.'
          : 'The draft could not be sent. Your entries are retained. Please try again.',
      );
      expect(model.setSavingDraft.mock.calls).toEqual([[true], [false]]);
      expect(model.customAnswers).toEqual(before);
      expect(model.setCustomAnswers).not.toHaveBeenCalled();
      expect(model.setStep).not.toHaveBeenCalled();
    },
  );

  it.each(['', 'not-an-email'])(
    'navigates to driver, reveals and focuses invalid email %j without sending',
    async (email) => {
      const { model, actions } = fixture();
      model.values.email = email;
      const control = document.createElement('input');
      control.autocomplete = 'email';
      model.formRef.current.append(control);
      const blur = vi.fn();
      control.addEventListener('blur', blur);
      const focus = vi.spyOn(control, 'focus');
      const frame = vi.fn();
      vi.stubGlobal('requestAnimationFrame', frame);
      await actions.saveDraft();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(model.setSavingDraft).not.toHaveBeenCalled();
      expect(model.setStep).toHaveBeenCalledExactlyOnceWith(1);
      expect(model.setDraftMessage).toHaveBeenLastCalledWith(
        'The draft could not be sent yet. Please check your details.',
      );
      expect(frame).toHaveBeenCalledTimes(1);
      frame.mock.calls[0]![0](0);
      expect(blur).toHaveBeenCalledTimes(1);
      expect(focus).toHaveBeenCalledTimes(1);
    },
  );

  it('does not send an invalid non-email draft or incorrectly navigate to email', async () => {
    const { model, actions } = fixture('de');
    model.values.firstName = 'x'.repeat(101);
    await actions.saveDraft();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(model.setStep).not.toHaveBeenCalled();
    expect(model.setDraftMessage).toHaveBeenLastCalledWith(
      'Der Entwurf konnte noch nicht gesendet werden. Bitte prüfe deine Angaben.',
    );
  });
});

describe('custom upload requests', () => {
  it('posts the file and merges credentials and filename without dropping existing answers', async () => {
    const { model, actions } = fixture();
    const uploaded = {
      objectId: '22222222-2222-4222-8222-222222222222',
      uploadToken: 'n'.repeat(48),
    };
    fetchMock.mockResolvedValue(new Response(JSON.stringify(uploaded)));
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    await actions.uploadCustomField('new / photo', file);
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      '/public/organizations/club%20%2F%20one/events/event%20%2F%20one/registration/custom-fields/new%20%2F%20photo/upload',
    );
    expect(options?.method).toBe('POST');
    expect(options?.body).toBeInstanceOf(FormData);
    expect((options?.body as FormData).get('file')).toBe(file);
    expect(model.setCustomAnswers).toHaveBeenCalledTimes(1);
    expect(
      model.setCustomAnswers.mock.calls[0]![0](model.customAnswers),
    ).toEqual({ ...model.customAnswers, 'new / photo': uploaded });
    expect(
      model.setUploadedNames.mock.calls[0]![0]({ old: 'old.png' }),
    ).toEqual({ old: 'old.png', 'new / photo': 'photo.png' });
  });

  it.each(['http', 'network', 'json'])(
    'rejects %s failures without replacing retained upload credentials',
    async (failure) => {
      const { model, actions } = fixture();
      if (failure === 'network')
        fetchMock.mockRejectedValue(new Error('offline'));
      else
        fetchMock.mockResolvedValue(
          new Response(failure === 'json' ? 'not-json' : null, {
            status: failure === 'http' ? 500 : 200,
          }),
        );
      await expect(
        actions.uploadCustomField(
          'photo',
          new File(['image'], 'photo.png', { type: 'image/png' }),
        ),
      ).rejects.toThrow('registration-upload-failed');
      expect(model.setCustomAnswers).not.toHaveBeenCalled();
      expect(model.setUploadedNames).not.toHaveBeenCalled();
      expect(model.customAnswers.photo).toEqual(retainedUpload);
    },
  );
});

it('loads retained draft values and saves upload references again without requiring a filename', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchMock.mockImplementation((url) =>
    String(url).endsWith('/form')
      ? new Promise<Response>(() => {})
      : Promise.resolve(new Response(null, { status: 202 })),
  );
  const container = document.createElement('div');
  const root = createRoot(container);
  let state!: ReturnType<typeof useRegistrationState>;
  function Harness() {
    state = useRegistrationState({
      organizationId: 'club',
      eventSlug: 'event',
      defaultLocale: 'en',
      initialDraft: draft(),
    });
    return null;
  }
  try {
    await act(async () => root.render(<Harness />));
    const { vehicles, accepted, customAnswers, ...values } = draft();
    expect(state.values).toEqual(values);
    expect(state.vehicles).toEqual(vehicles);
    expect(state.accepted).toEqual(accepted);
    expect(state.customAnswers).toEqual(customAnswers);
    expect(state.uploadedNames).toEqual({});
    await act(async () => {
      await createRegistrationDraftActions(
        { ...state, steps: [{ id: 'driver' }] } as unknown as RegistrationModel,
        'club',
        'event',
      ).saveDraft();
    });
    const [, options] = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/drafts'),
    )!;
    expect(JSON.parse(String(options?.body)).draft).toEqual(draft());
    expect(state.customAnswers.photo).toEqual(retainedUpload);
    expect(state.draftMessage).toMatch(/^Draft request sent · /);
  } finally {
    act(() => root.unmount());
  }
});
