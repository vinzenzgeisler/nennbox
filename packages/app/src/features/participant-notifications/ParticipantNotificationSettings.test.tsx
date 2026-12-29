// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { ParticipantNotificationSettings } from './ParticipantNotificationSettings.js';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { participantNotificationKeys } from '@nennbox/contracts';
const settings = Object.fromEntries(
  participantNotificationKeys.map((key) => [
    key,
    {
      de: {
        enabled: true,
        subject: 'Betreff {{eventName}}',
        text: 'Hallo {{recipientName}}\n{{portalUrl}}',
      },
      en: { enabled: true, subject: 'Subject', text: 'Body' },
    },
  ]),
);
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
it('shows all bilingual fields read-only for a non-admin', async () => {
  const fetch = vi.fn(
    async (...args: [string, RequestInit?]) => (
      void args,
      {
        ok: true,
        json: async () => settings,
      }
    ),
  );
  vi.stubGlobal('fetch', fetch);
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={['organization:read']}>
        <ParticipantNotificationSettings />
      </SessionPermissions.Provider>,
    ),
  );
  expect(container.querySelectorAll('fieldset')).toHaveLength(18);
  expect(container.querySelector('.nb-app-view')).not.toBeNull();
  const cards = [...container.querySelectorAll('.nb-app-section-card')];
  expect(cards).toHaveLength(participantNotificationKeys.length);
  expect(
    cards.every(
      (card) =>
        card.querySelectorAll('.nb-app-grid-two > fieldset').length === 2,
    ),
  ).toBe(true);
  expect(
    [...container.querySelectorAll('fieldset')].every(
      (field) => field.disabled,
    ),
  ).toBe(true);
  expect(container.querySelector('button')).toBeNull();
});
it('allows administrators to save and preserves multiline content', async () => {
  const fetch = vi.fn(
    async (...args: [string, RequestInit?]) => (
      void args,
      {
        ok: true,
        json: async () => settings,
      }
    ),
  );
  vi.stubGlobal('fetch', fetch);
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={['organization:update']}>
        <ParticipantNotificationSettings />
      </SessionPermissions.Provider>,
    ),
  );
  expect(container.querySelector('fieldset')!.disabled).toBe(false);
  await act(async () => container.querySelector('button')!.click());
  expect(fetch).toHaveBeenCalledTimes(2);
  const init = fetch.mock.calls[1]?.[1] as RequestInit;
  expect(init.method).toBe('PATCH');
  expect(JSON.parse(init.body as string).accepted.de.text).toContain('\n');
  expect(container.textContent).toContain('Vorlagen gespeichert');
});
