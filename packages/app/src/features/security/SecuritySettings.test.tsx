// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SecuritySettings } from './SecuritySettings.js';
import {
  listPasskeys,
  listStaffSessions,
  registerPasskey,
  removePasskey,
  renamePasskey,
  revokeOtherStaffSessions,
  revokeStaffSession,
} from '../../passkeys.js';

vi.mock('../../passkeys.js', () => ({
  passkeysSupported: () => true,
  listPasskeys: vi.fn(),
  listStaffSessions: vi.fn(),
  registerPasskey: vi.fn(),
  removePasskey: vi.fn(),
  renamePasskey: vi.fn(),
  revokeStaffSession: vi.fn(),
  revokeOtherStaffSessions: vi.fn(),
}));
vi.mock('../../auth.js', () => ({ signOut: vi.fn() }));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const flush = () =>
  act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  vi.mocked(listPasskeys).mockResolvedValue([
    {
      id: 'pk-1',
      name: 'iPhone',
      deviceType: 'multiDevice',
      backedUp: true,
      createdAt: '2026-12-01T10:00:00Z',
      lastUsedAt: '2026-12-12T09:00:00Z',
    },
  ]);
  vi.mocked(listStaffSessions).mockResolvedValue([
    {
      id: 's-1',
      device: 'Chrome · Windows',
      createdAt: '2026-12-13T08:00:00Z',
      lastSeenAt: '2026-12-13T09:30:00Z',
      current: true,
    },
    {
      id: 's-2',
      device: 'Safari · iPhone',
      createdAt: '2026-12-10T08:00:00Z',
      lastSeenAt: '2026-12-11T09:30:00Z',
      current: false,
    },
  ]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const button = (text: string) =>
  [...host.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().includes(text),
  )!;
const setInput = (value: string) => {
  const input = host.querySelector('input')!;
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('SecuritySettings', () => {
  it('lists passkeys and devices, marks the current session and revokes others', async () => {
    await act(async () => root.render(<SecuritySettings locale="de" />));
    await flush();
    expect(host.textContent).toContain('iPhone');
    expect(host.textContent).toContain('Chrome · Windows');
    expect(host.textContent).toContain('Dieses Gerät');
    expect(button('Passkey hinzufügen')).toBeTruthy();

    await act(async () => button('Alle anderen abmelden').click());
    expect(revokeOtherStaffSessions).toHaveBeenCalledTimes(1);

    const otherRow = [...host.querySelectorAll('li')].find((li) =>
      li.textContent?.includes('Safari · iPhone'),
    )!;
    await act(async () =>
      [...otherRow.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Abmelden'))!
        .click(),
    );
    expect(revokeStaffSession).toHaveBeenCalledWith('s-2');
  });

  it('registers, renames and removes a passkey in English', async () => {
    await act(async () => root.render(<SecuritySettings locale="en" />));
    await flush();
    await act(async () => setInput('MacBook'));
    await act(async () => button('Add passkey').click());
    expect(registerPasskey).toHaveBeenCalledWith('MacBook');

    const row = [...host.querySelectorAll('li')].find((li) =>
      li.textContent?.includes('iPhone'),
    )!;
    await act(async () =>
      [...row.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Rename'))!
        .click(),
    );
    await act(async () => setInput('Work iPhone'));
    await act(async () => button('Save').click());
    expect(renamePasskey).toHaveBeenCalledWith('pk-1', 'Work iPhone');

    const row2 = [...host.querySelectorAll('li')].find((li) =>
      li.textContent?.includes('iPhone'),
    )!;
    await act(async () =>
      [...row2.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Remove'))!
        .click(),
    );
    expect(host.textContent).toContain('Really remove this passkey?');
    await act(async () =>
      [
        ...host.querySelectorAll<HTMLButtonElement>(
          '.nb-security-confirm button',
        ),
      ]
        .find((b) => b.textContent?.includes('Remove'))!
        .click(),
    );
    expect(removePasskey).toHaveBeenCalledWith('pk-1');
  });
});
