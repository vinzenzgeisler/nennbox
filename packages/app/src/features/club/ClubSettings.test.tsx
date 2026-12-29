// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAuthClient, type AuthClient } from '../../auth.js';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { ClubSettings } from './ClubSettings.js';

const organization = {
  name: 'MSC Beispiel',
  address: 'Hauptstraße 1\n12345 Beispielstadt',
  imprintUrl: 'https://msc.example/impressum',
  privacyUrl: null,
};
const adminFetch = vi.fn();
const client = {
  restoreAdminSession: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  getAdminIdentity: () => null,
  adminFetch,
  emailCode: { requestEmailCode: vi.fn(), verifyEmailCode: vi.fn() },
} satisfies AuthClient;
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const setValue = (
  field: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) => {
  const proto =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const field = (name: string) =>
  container.querySelector<HTMLInputElement & HTMLTextAreaElement>(
    `[name="${name}"]`,
  )!;
const render = (permissions: string[]) =>
  act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <ClubSettings />
      </SessionPermissions.Provider>,
    ),
  );
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.localStorage.setItem('nennbox.auth.locale', 'de');
  configureAuthClient(client);
  adminFetch.mockReset();
  adminFetch.mockImplementation(async (_path: string, init?: RequestInit) =>
    init?.method === 'PATCH' ? json({}) : json(organization),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('ClubSettings', () => {
  it('loads the saved address and saves a changed one through the organization endpoint', async () => {
    await render(['organization:read', 'organization:update']);
    expect(container.querySelector('.nb-app-view')).not.toBeNull();
    expect(
      [...container.querySelectorAll('.nb-app-section-card h2')].map(
        (heading) => heading.textContent,
      ),
    ).toEqual(['Name und Anschrift', 'Rechtliche Links']);
    expect(
      [...container.querySelectorAll('h2')].map(
        (heading) => heading.textContent,
      ),
    ).toEqual(['Vereinsdaten', 'Name und Anschrift', 'Rechtliche Links']);
    expect(
      field('club-address').closest('section')?.querySelector('h2')
        ?.textContent,
    ).toBe('Name und Anschrift');
    expect(
      field('club-imprint').closest('section')?.querySelector('h2')
        ?.textContent,
    ).toBe('Rechtliche Links');
    expect(field('club-address').value).toBe(organization.address);
    await act(async () =>
      setValue(field('club-address'), ' Neue Straße 2\n54321 Ort '),
    );
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    const call = adminFetch.mock.calls.find(
      ([, init]) => init?.method === 'PATCH',
    )!;
    expect(call[0]).toBe('/admin/organization');
    expect(JSON.parse(call[1].body)).toEqual({
      name: 'MSC Beispiel',
      address: 'Neue Straße 2\n54321 Ort',
      imprintUrl: 'https://msc.example/impressum',
      privacyUrl: null,
    });
    expect(container.textContent).toContain('Vereinsdaten gespeichert.');
  });

  it('clears the address with null and rejects what the assistant rejects', async () => {
    await render(['organization:update']);
    await act(async () => setValue(field('club-address'), '  '));
    await act(async () => setValue(field('club-imprint'), 'kein link'));
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(
      adminFetch.mock.calls.some(([, init]) => init?.method === 'PATCH'),
    ).toBe(false);
    expect(container.textContent).toContain('keine gültige Webadresse');
    await act(async () =>
      setValue(field('club-imprint'), 'https://msc.example/impressum'),
    );
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    const call = adminFetch.mock.calls.find(
      ([, init]) => init?.method === 'PATCH',
    )!;
    expect(JSON.parse(call[1].body).address).toBeNull();
  });

  it('shows the failure and keeps the entry when saving is refused', async () => {
    adminFetch.mockImplementation(async (_path: string, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? json({ error: 'Forbidden' }, 403)
        : json(organization),
    );
    await render(['organization:update']);
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(container.textContent).toContain('nicht gespeichert werden');
    expect(container.textContent).not.toContain('Vereinsdaten gespeichert.');
    expect(field('club-address').value).toBe(organization.address);
  });

  it('is read-only without the update permission', async () => {
    await render(['organization:read']);
    expect(field('club-address').disabled).toBe(true);
    expect(field('club-name').disabled).toBe(true);
    expect(container.querySelector('button')).toBeNull();
    expect(container.textContent).toContain('Nur Administratoren');
  });

  it('speaks English when the stored locale is English', async () => {
    window.localStorage.setItem('nennbox.auth.locale', 'en');
    await render(['organization:update']);
    expect(container.textContent).toContain('Club details');
    expect(container.textContent).toContain('Postal address');
    expect(container.querySelector('[lang]')!.getAttribute('lang')).toBe('en');
  });

  it('shows an error when the club cannot be loaded', async () => {
    adminFetch.mockResolvedValue(json({ error: 'x' }, 500));
    await render(['organization:update']);
    expect(container.textContent).toContain('konnten nicht geladen werden');
    const retry = container.querySelector('button')!;
    expect(retry.textContent).toBe('Erneut versuchen');
    expect(container.querySelector('input')).toBeNull();
    adminFetch.mockResolvedValue(json(organization));
    await act(async () => retry.click());
    expect(field('club-name').value).toBe(organization.name);
    expect(container.textContent).not.toContain('konnten nicht geladen werden');
  });
});
