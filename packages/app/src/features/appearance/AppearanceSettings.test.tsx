// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultRegistrationFormConfig as defaults } from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import {
  SessionAccess,
  SessionPermissions,
} from '../shell/SessionPermissions.js';
import { invalidateRegistrationConfig } from '../registration/useRegistrationConfig.js';
import { AppearanceSettings } from './AppearanceSettings.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  invalidateRegistrationConfig();
  vi.mocked(adminFetch).mockImplementation(async (path) =>
    Response.json({
      inheritedConfig: defaults,
      effectiveConfig: defaults,
      config: String(path).includes('/events/')
        ? {
            branding: { ...defaults.branding, primaryColor: '#FFFFFF' },
            welcomeText: 'Hello',
          }
        : defaults,
    }),
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function mount(permissions = ['organization:update', 'event:write']) {
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <AppearanceSettings eventId="event" locale="de" />
      </SessionPermissions.Provider>,
    ),
  );
}
async function press(text: string) {
  const button = [...host.querySelectorAll('button')].find(
    (item) => item.textContent === text,
  )!;
  expect(button).toBeDefined();
  await act(async () => button.click());
}
it('warns about contrast without blocking save and updates both previews', async () => {
  await mount();
  expect(host.textContent).toContain('zu wenig Kontrast');
  expect(host.querySelectorAll('.nb-brand-preview')).toHaveLength(2);
  const color = host.querySelector<HTMLInputElement>('input[type="color"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(color, '#663399');
    color.dispatchEvent(new Event('input', { bubbles: true }));
    color.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(
    host
      .querySelector<HTMLElement>('.nb-brand-preview')!
      .style.getPropertyValue('--brand-primary'),
  ).toBe('#663399');
  await press('Änderungen speichern');
  expect(
    vi.mocked(adminFetch).mock.calls.some(([, init]) => init?.method === 'PUT'),
  ).toBe(true);
});
it('switches scope and resets only appearance overrides, preserving other settings', async () => {
  vi.mocked(adminFetch).mockImplementation(async (path) =>
    Response.json({
      inheritedConfig: defaults,
      effectiveConfig: defaults,
      config: String(path).includes('/events/')
        ? {
            branding: { ...defaults.branding, primaryColor: '#FFFFFF' },
            welcomeText: 'Hello',
            organizerNotice: 'Keep me',
          }
        : defaults,
    }),
  );
  await mount();
  const scope = host.querySelector('select')!;
  await act(async () => {
    scope.value = 'organization';
    scope.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(
    host
      .querySelector<HTMLInputElement>('input[type="color"]')!
      .value.toUpperCase(),
  ).toBe(defaults.branding.primaryColor.toUpperCase());
  await act(async () => {
    scope.value = 'event';
    scope.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await press('Auf Vereinsstandard zurücksetzen');
  expect(host.textContent).toContain('Vom Vereinsstandard übernommen.');
  await press('Änderungen speichern');
  const put = vi
    .mocked(adminFetch)
    .mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(put[0]).toBe('/admin/events/event/registration-form-config');
  expect(JSON.parse(String(put[1]?.body))).toEqual({
    organizerNotice: 'Keep me',
  });
});
it('shows a read-only view and disables all editing without write permission', async () => {
  await mount([]);
  expect(host.textContent).toContain('Schreibgeschützte Ansicht');
  expect(
    [...host.querySelectorAll('input,textarea')].every(
      (input) => (input as HTMLInputElement).disabled,
    ),
  ).toBe(true);
  expect(
    [...host.querySelectorAll('button')].some(
      (item) => item.textContent === 'Änderungen speichern',
    ),
  ).toBe(false);
});
it('uses English copy and exposes the server upload validation error', async () => {
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={['event:write']}>
        <AppearanceSettings eventId="event" locale="en" />
      </SessionPermissions.Provider>,
    ),
  );
  expect(host.textContent).toContain('Appearance');
  vi.mocked(adminFetch).mockResolvedValueOnce(
    Response.json({ error: 'Invalid image size' }, { status: 413 }),
  );
  const file =
    host.querySelectorAll<HTMLInputElement>('input[type="file"]')[2]!;
  await act(async () => {
    Object.defineProperty(file, 'files', {
      value: [new File(['x'], 'icon.png', { type: 'image/png' })],
    });
    file.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(host.textContent).toContain('The file is empty or too large.');
  const call = vi
    .mocked(adminFetch)
    .mock.calls.find(([, init]) => init?.method === 'POST')!;
  expect(call[0]).toBe('/admin/events/event/registration-assets');
  expect((call[1]?.body as FormData).get('kind')).toBe('icon');
});

it('hides club scope and all asset controls, saving only the changed event colour', async () => {
  const inherited = {
    ...defaults,
    branding: {
      ...defaults.branding,
      logoLightObjectId: '00000000-0000-4000-8000-000000000001',
    },
  };
  vi.mocked(adminFetch).mockResolvedValue(
    Response.json({
      config: {},
      inheritedConfig: inherited,
      effectiveConfig: inherited,
    }),
  );
  await act(async () =>
    root.render(
      <SessionAccess permissions={['event:write']} eventScoped={true}>
        <AppearanceSettings eventId="event" locale="de" />
      </SessionAccess>,
    ),
  );
  expect(
    [...host.querySelector('select')!.options].map((option) => option.value),
  ).toEqual(['event']);
  expect(host.querySelector('input[type="file"]')).toBeNull();
  expect(host.textContent).toContain('bleiben vereinsweit gesperrt');
  const color = host.querySelector<HTMLInputElement>('input[type="color"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(color, '#663399');
    color.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await press('Änderungen speichern');
  const put = vi
    .mocked(adminFetch)
    .mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(put[0]).toBe('/admin/events/event/registration-form-config');
  expect(JSON.parse(String(put[1]?.body))).toEqual({
    branding: { primaryColor: '#663399' },
  });
  expect(
    vi
      .mocked(adminFetch)
      .mock.calls.some(([path]) =>
        String(path).includes('/admin/organization'),
      ),
  ).toBe(false);
});

it('keeps legacy event asset references closed rather than offering a nonfunctional save', async () => {
  vi.mocked(adminFetch).mockResolvedValue(
    Response.json({
      config: {
        branding: { logoLightObjectId: '00000000-0000-4000-8000-000000000001' },
      },
      inheritedConfig: defaults,
      effectiveConfig: defaults,
    }),
  );
  await act(async () =>
    root.render(
      <SessionAccess permissions={['event:write']} eventScoped={true}>
        <AppearanceSettings eventId="event" locale="de" />
      </SessionAccess>,
    ),
  );
  expect(host.textContent).toContain('eigene Bildverweise');
  expect(host.querySelector('input,textarea,button')).toBeNull();
});
