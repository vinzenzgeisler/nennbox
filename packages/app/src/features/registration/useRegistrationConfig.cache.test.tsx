// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
} from '@nennbox/contracts';
import {
  invalidateRegistrationConfig,
  useRegistrationConfig,
} from './useRegistrationConfig.js';

const answers = { organization: defaultRegistrationFormConfig, event: {} };
const adminFetch = vi.fn(async (path: string) => ({
  ok: true,
  status: 200,
  json: async () => ({
    inheritedConfig: answers.organization,
    effectiveConfig: mergeRegistrationFormConfig(
      answers.organization,
      answers.event,
    ),
    config: path.includes('/events/') ? answers.event : answers.organization,
  }),
}));
vi.mock('../../auth.js', () => ({
  adminFetch: (path: string) => adminFetch(path),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let seen: { loaded: boolean; phone: string }[] = [];
function Probe() {
  const { loaded, config } = useRegistrationConfig('event-one');
  seen.push({ loaded, phone: config.fields.phone.state });
  return null;
}
async function open() {
  seen = [];
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root.render(<Probe />));
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  invalidateRegistrationConfig();
  adminFetch.mockClear();
  answers.event = {};
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('paints a revisited page from the last answer at once, then revalidates', async () => {
  await open();
  expect(seen[0]?.loaded).toBe(false);
  act(() => root.unmount());
  const requests = adminFetch.mock.calls.length;

  await open();
  // First render of the revisit already shows the loaded editor ...
  expect(seen[0]?.loaded).toBe(true);
  // ... and the answer is checked again in the background.
  expect(adminFetch.mock.calls.length).toBeGreaterThan(requests);
});

it('shows a newer server answer on the revisit', async () => {
  await open();
  act(() => root.unmount());
  answers.event = { fields: { phone: { state: 'required' } } };
  await open();
  expect(seen[0]?.phone).not.toBe('required');
  expect(seen.at(-1)?.phone).toBe('required');
});

it('does not reuse an answer after a save invalidated it', async () => {
  await open();
  act(() => root.unmount());
  invalidateRegistrationConfig();
  await open();
  expect(seen[0]?.loaded).toBe(false);
});
