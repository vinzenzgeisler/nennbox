import { beforeEach, expect, it, vi } from 'vitest';
import { adminFetch } from '../../auth.js';
import { createEventSetup } from './createEventSetup.js';
import { loadEvent, saveEvent } from './eventSetupApi.js';
import { loadSetupDraft } from './loadSetupDraft.js';
import { initialState } from './eventSetupState.js';

vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
const event = {
  id: 'language-event',
  name: 'Languages',
  slug: 'languages',
  startsOn: '2027-01-01',
  endsOn: '2027-01-02',
  status: 'draft',
};
const response = (data: unknown) =>
  Promise.resolve(new Response(JSON.stringify(data)));
const draft = () => ({
  ...initialState().draft,
  name: event.name,
  slug: event.slug,
  startsOn: event.startsOn,
  endsOn: event.endsOn,
  classes: [],
});
const body = () =>
  JSON.parse(String(vi.mocked(adminFetch).mock.calls[0]?.[1]?.body));
beforeEach(() => vi.resetAllMocks());

it.each([['de'], ['en'], ['de', 'en'], ['en', 'cs', 'pl']] as const)(
  'retains explicit languages %j across load and existing-event PATCH',
  async (...languages) => {
    vi.mocked(adminFetch).mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/classes') || url.endsWith('/pricing'))
        return response([]);
      if (url.endsWith('/consents')) return response({ terms: [] });
      if (url.endsWith('/payment-recipient'))
        return response({ recipient: null });
      return response({ ...event, languages });
    });
    const { draft: loaded } = await loadSetupDraft(
      event.id,
      new AbortController().signal,
    );
    expect(loaded.languages).toEqual(languages);
    vi.mocked(adminFetch).mockClear();
    expect((await saveEvent(loaded)).languages).toEqual(languages);
    expect(vi.mocked(adminFetch).mock.calls[0]?.[1]?.method).toBe('PATCH');
    expect(body().languages).toEqual(languages);
  },
);

it('sends languages through atomic setup and returns the stored list', async () => {
  vi.mocked(adminFetch).mockImplementation(() =>
    response({ ...event, languages: ['en'] }),
  );
  expect(
    (await createEventSetup({ ...draft(), languages: ['en'] })).languages,
  ).toEqual(['en']);
  expect(String(vi.mocked(adminFetch).mock.calls[0]?.[0])).toBe(
    '/admin/events/setup',
  );
  expect(body().event.languages).toEqual(['en']);
});

it('also preserves languages on the ordinary event creation route', async () => {
  vi.mocked(adminFetch).mockImplementation(() =>
    response({ ...event, languages: ['de'] }),
  );
  await saveEvent({ ...draft(), languages: ['de'] });
  expect(vi.mocked(adminFetch).mock.calls[0]?.[1]?.method).toBe('POST');
  expect(body().languages).toEqual(['de']);
});

it('projects legacy responses as DE+EN without injecting languages into unrelated PATCHes', async () => {
  vi.mocked(adminFetch).mockImplementation(() => response(event));
  expect((await loadEvent(event.id)).languages).toEqual(['de', 'en']);
  vi.mocked(adminFetch).mockClear();
  const legacy = { ...draft(), id: event.id };
  delete legacy.languages;
  await saveEvent(legacy);
  expect(body()).not.toHaveProperty('languages');
});

it('keeps new draft language defaults independent between resets', () => {
  const first = initialState().draft;
  first.languages?.pop();
  expect(initialState().draft.languages).toEqual(['de', 'en']);
});
