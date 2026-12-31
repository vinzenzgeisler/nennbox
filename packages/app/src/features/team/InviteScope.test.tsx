// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TeamView } from './TeamView.js';
import { adminFetch } from '../../auth.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
let root: Root;
let container: HTMLDivElement;
const person = (id: string, scopeKind: string, names: string[]) => ({
  id,
  displayName: 'Person ' + id,
  email: id + '@example.org',
  role: 'office',
  status: 'active',
  lastSignedInAt: null,
  scopeKind,
  events: names.map((name) => ({ id: name, name })),
});
const snapshot = {
  members: [
    { ...person('a', 'organization', []), role: 'admin' },
    { ...person('b', 'event', ['Frühjahrslauf']) },
    { ...person('c', 'event', ['Frühjahrslauf', 'Herbstlauf', 'Nachtlauf']) },
  ],
  invitations: [
    {
      id: 'i',
      email: 'neu@example.org',
      role: 'viewer',
      expiresAt: '2099-01-01T00:00:00Z',
      revokedAt: null,
      redeemedAt: null,
      scopeKind: 'event',
      events: [{ id: 'e1', name: 'Frühjahrslauf' }],
    },
  ],
  history: [],
};
const events = [
  { id: 'e1', name: 'Frühjahrslauf', slug: 'f', status: 'open' },
  { id: 'e2', name: 'Herbstlauf', slug: 'h', status: 'draft' },
  { id: 'e3', name: 'Altlauf', slug: 'a', status: 'archived' },
];
const json = (data: unknown) => new Response(JSON.stringify(data));
const mutations = () =>
  vi.mocked(adminFetch).mock.calls.filter(([, init]) => init?.method);
const rows = () => [...container.querySelectorAll('li')];
const click = async (node: Element | null | undefined) =>
  act(async () => (node as HTMLElement).click());
const submit = async () =>
  act(async () => {
    document
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(adminFetch).mockImplementation(async (url, init) =>
    init?.method
      ? new Response(null, { status: 204 })
      : json(String(url).startsWith('/admin/events') ? events : snapshot),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<TeamView />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it('shows the whole club or the event names as quiet pills, shortened to +N', () => {
  expect(rows()[0]!.textContent).toContain('Ganzer Verein');
  expect(rows()[1]!.textContent).toContain('Frühjahrslauf');
  expect(rows()[1]!.textContent).not.toContain('Ganzer Verein');
  expect(rows()[2]!.textContent).toContain('Herbstlauf');
  expect(rows()[2]!.textContent).toContain('+1');
  expect(rows()[2]!.textContent).not.toContain('Nachtlauf');
  expect(rows()[3]!.textContent).toContain('Frühjahrslauf');
});
it('invites the whole club by default and needs at least one event for a restricted invitation', async () => {
  await click(
    [...container.querySelectorAll('button')].find(
      (node) => node.textContent === 'Person einladen',
    ),
  );
  const scope = (value: string) =>
    document.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
  expect(scope('organization').checked).toBe(true);
  const dialog = () => document.querySelector('dialog')!.textContent;
  expect(dialog()).not.toContain('Herbstlauf');
  await click(scope('events'));
  expect(dialog()).toContain('Wähle mindestens eine');
  expect(dialog()).toContain('Herbstlauf');
  expect(dialog()).not.toContain('Altlauf');
  const submitButton = document.querySelector<HTMLButtonElement>(
    'button[form="team-dialog-form"]',
  )!;
  expect(submitButton.disabled).toBe(true);
  const mail = document.querySelector<HTMLInputElement>('input[type="email"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(mail, 'neu@example.org');
    mail.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await submit();
  expect(mutations()).toHaveLength(0);
  await click(document.querySelector('input[type="checkbox"]'));
  expect(submitButton.disabled).toBe(false);
  await submit();
  expect(JSON.parse(String(mutations()[0]?.[1]?.body))).toEqual({
    email: 'neu@example.org',
    role: 'viewer',
    eventIds: ['e1'],
  });
});
