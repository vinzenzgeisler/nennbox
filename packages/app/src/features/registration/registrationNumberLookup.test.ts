import { afterEach, expect, it, vi } from 'vitest';
import {
  lookupRegistrationNumber,
  type NumberAvailability,
} from './registrationNumberLookup.js';
afterEach(() => vi.unstubAllGlobals());
it('ends loading with an honest error after a lookup failure', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  let state: NumberAvailability = {};
  const lookup = { current: {} as Record<number, string> };
  await lookupRegistrationNumber({
    value: '12',
    index: 0,
    lookup,
    setAvailability: (update) => {
      state = typeof update === 'function' ? update(state) : update;
    },
    organizationId: 'club',
    eventSlug: 'event',
  });
  expect(state[0]).toBe('error');
});
it('does not replace a newer number with a stale response', async () => {
  let finish!: (value: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    ),
  );
  let state: NumberAvailability = {};
  const lookup = { current: {} as Record<number, string> };
  const pending = lookupRegistrationNumber({
    value: '12',
    index: 0,
    lookup,
    setAvailability: (update) => {
      state = typeof update === 'function' ? update(state) : update;
    },
    organizationId: 'club',
    eventSlug: 'event',
  });
  lookup.current[0] = '13';
  finish(new Response(JSON.stringify({ available: true })));
  await pending;
  expect(state[0]).toBeNull();
});
