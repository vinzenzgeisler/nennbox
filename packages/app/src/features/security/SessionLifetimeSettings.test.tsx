// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminFetch } from '../../auth.js';
import { SessionAccess } from '../shell/SessionPermissions.js';
import { SessionLifetimeSettings } from './SessionLifetimeSettings.js';

vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
const day = 86_400_000;
const policy = { idleTimeoutMs: 7 * day, absoluteTimeoutMs: 30 * day };
const response = (value: unknown = policy, status = 200) =>
  new Response(JSON.stringify(value), { status });
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(adminFetch).mockReset().mockResolvedValue(response());
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const render = (
  permissions = ['role:admin'],
  eventScoped = false,
  locale: 'de' | 'en' = 'de',
) =>
  act(async () =>
    root.render(
      <SessionAccess permissions={permissions} eventScoped={eventScoped}>
        <SessionLifetimeSettings locale={locale} />
      </SessionAccess>,
    ),
  );
const select = () => host.querySelector('select')!;
const input = () => host.querySelector('input')!;
const save = () =>
  host.querySelector<HTMLButtonElement>('button[type=submit]')!;
const change = async (
  field: HTMLInputElement | HTMLSelectElement,
  value: string,
) => {
  const prototype =
    field instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLSelectElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(
      field,
      value,
    );
    field.dispatchEvent(
      new Event(field instanceof HTMLInputElement ? 'input' : 'change', {
        bubbles: true,
      }),
    );
  });
};

describe('club session duration', () => {
  it('loads the server values, offers four choices and associates the shared-device hint', async () => {
    await render();
    expect(adminFetch).toHaveBeenCalledWith(
      '/admin/organization/staff-session-policy',
      expect.objectContaining({
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(select().value).toBe(String(7 * day));
    expect([...select().options].map((option) => Number(option.value))).toEqual(
      [day / 2, day, 7 * day, 30 * day],
    );
    expect(
      document.getElementById(select().getAttribute('aria-describedby')!)
        ?.textContent,
    ).toBe(
      'Kürzer ist sicherer auf geteilten Geräten; die Dauer verlängert sich bei jeder Nutzung.',
    );
    expect(input().value).toBe('30');
    expect(save().disabled).toBe(true);
  });
  it.each([day / 2, day, 7 * day, 30 * day])(
    'saves the selected idle duration %s with a bounded absolute duration',
    async (idle) => {
      await render();
      await change(select(), String(idle));
      await change(input(), '90');
      vi.mocked(adminFetch).mockResolvedValueOnce(
        response({ idleTimeoutMs: idle, absoluteTimeoutMs: 90 * day }),
      );
      await act(async () => save().click());
      expect(adminFetch).toHaveBeenLastCalledWith(
        '/admin/organization/staff-session-policy',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idleTimeoutMs: idle,
            absoluteTimeoutMs: 90 * day,
          }),
        },
      );
      expect(host.textContent).toContain('Sitzungsdauer gespeichert.');
      expect(save().disabled).toBe(true);
    },
  );
  it.each(['', '0', '91', '1.5'])(
    'does not save invalid absolute days: %s',
    async (value) => {
      await render();
      await change(input(), value);
      expect(save().disabled).toBe(true);
      await act(async () =>
        host
          .querySelector('form')!
          .dispatchEvent(
            new Event('submit', { bubbles: true, cancelable: true }),
          ),
      );
      expect(adminFetch).toHaveBeenCalledTimes(1);
    },
  );
  it.each([
    [[], false],
    [['role:viewer'], false],
    [['role:admin'], true],
  ] as const)(
    'does not show or request club policy without club-admin access: %j %s',
    async (permissions, scoped) => {
      await render([...permissions], scoped);
      expect(host.textContent).toBe('');
      expect(adminFetch).not.toHaveBeenCalled();
    },
  );
  it('respects a server denial even when local presentation permissions allow it', async () => {
    vi.mocked(adminFetch).mockResolvedValueOnce(response({}, 403));
    await render();
    expect(host.textContent).toContain(
      'Nur Administratoren mit Vereinsrechten',
    );
    expect(host.querySelector('form')).toBeNull();
  });
  it('removes controls when the backend denies a write', async () => {
    await render();
    await change(input(), '1');
    vi.mocked(adminFetch).mockResolvedValueOnce(response({}, 403));
    await act(async () => save().click());
    expect(host.textContent).toContain(
      'Nur Administratoren mit Vereinsrechten',
    );
    expect(host.querySelector('form')).toBeNull();
  });
  it('keeps unsaved input on write failure and allows retry', async () => {
    await render();
    await change(input(), '12');
    vi.mocked(adminFetch).mockRejectedValueOnce(new Error('offline'));
    await act(async () => save().click());
    expect(host.textContent).toContain('Deine Eingaben bleiben erhalten.');
    expect(input().value).toBe('12');
    expect(save().disabled).toBe(false);
  });
  it('offers an English load-error retry without writing fallback defaults', async () => {
    vi.mocked(adminFetch).mockRejectedValueOnce(new Error('offline'));
    await render(['role:admin'], false, 'en');
    expect(host.textContent).toContain(
      'The session duration could not be loaded.',
    );
    expect(host.querySelector('form')).toBeNull();
    await act(async () =>
      host.querySelector<HTMLButtonElement>('button')!.click(),
    );
    expect(select().value).toBe(String(7 * day));
    expect(host.textContent).toContain('Absolute limit in days');
  });
});
