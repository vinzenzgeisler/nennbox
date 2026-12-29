// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signOut } from '../../auth.js';
import { SecuritySettings } from './SecuritySettings.js';
import {
  requestStepUpEmail,
  redeemStepUpEmail,
  confirmStepUpPasskey,
} from './step-up.js';
import {
  listPasskeys,
  listStaffSessions,
  registerPasskey,
  removePasskey,
  renamePasskey,
  revokeOtherStaffSessions,
  revokeStaffSession,
} from '../../passkeys.js';

const capability = vi.hoisted(() => ({ enabled: true }));
vi.mock('./step-up.js', async (original) => ({
  ...(await original<typeof import('./step-up.js')>()),
  requestStepUpEmail: vi.fn(),
  redeemStepUpEmail: vi.fn(),
  confirmStepUpPasskey: vi.fn(),
}));
vi.mock('../../usePasskeyCapability.js', () => ({
  usePasskeyCapability: () => capability.enabled,
}));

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
  capability.enabled = true;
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
  it('disables passkeys on an unsuitable canonical host while keeping devices available', async () => {
    capability.enabled = false;
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    expect(host.textContent).toContain(
      'Passkeys benötigen einen geeigneten Domainnamen',
    );
    expect(button('Passkey hinzufügen')).toBeUndefined();
    expect(listPasskeys).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Chrome · Windows');
  });
  it('lists passkeys and devices, marks the current session and revokes others', async () => {
    await act(async () => root.render(<SecuritySettings locale="de" />));
    await flush();
    expect(host.textContent).toContain('iPhone');
    expect(host.querySelector('.nb-app-view')).not.toBeNull();
    expect(host.querySelectorAll('.nb-app-section-card')).toHaveLength(3);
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
    expect(host.querySelector('input')).toBeNull();
    expect(button('Add passkey').classList.contains('nb-app-btn-primary')).toBe(
      true,
    );
    expect(button('Add passkey').querySelector('i')).toBeNull();
    await act(async () => button('Add passkey').click());
    expect(registerPasskey).toHaveBeenCalledWith('Chrome · Windows');
    expect(host.querySelector('.nb-app-notice-success')?.textContent).toContain(
      'Passkey added.',
    );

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
  it('hides sign-out controls when only the current session exists', async () => {
    vi.mocked(listStaffSessions).mockResolvedValue([
      {
        id: 's-1',
        device: 'Chrome · Linux',
        createdAt: '',
        lastSeenAt: '',
        current: true,
      },
    ]);
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    expect(button('Abmelden')).toBeUndefined();
    expect(button('Alle anderen abmelden')).toBeUndefined();
  });

  it('opens mobile actions and requires confirmation before removal', async () => {
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    const opener = host.querySelector<HTMLButtonElement>(
      '.nb-security-mobile-actions button',
    )!;
    expect(opener.getAttribute('aria-haspopup')).toBe('dialog');
    await act(async () => opener.click());
    const sheet =
      document.querySelector('dialog.nb-bottom-sheet') ??
      document.querySelector('dialog');
    expect(sheet).toBeTruthy();
    const remove = [...sheet!.querySelectorAll('button')].find(
      (item) => item.textContent === 'Entfernen',
    )!;
    expect(remove.classList.contains('is-danger')).toBe(true);
    await act(async () => remove.click());
    expect(removePasskey).not.toHaveBeenCalled();
    expect(sheet!.textContent).toContain('Passkey wirklich entfernen?');
    await act(async () =>
      [...sheet!.querySelectorAll('button')]
        .find((item) => item.textContent === 'Entfernen')!
        .click(),
    );
    expect(removePasskey).toHaveBeenCalledWith('pk-1');
  });

  it('confirms inline by email and automatically retries registration without signing out', async () => {
    vi.mocked(registerPasskey).mockRejectedValueOnce(
      new Error('reauthentication_required'),
    );
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    await act(async () => button('Passkey hinzufügen').click());
    expect(host.textContent).not.toContain('Das hat nicht geklappt');
    expect(host.textContent).toContain('Du bleibst angemeldet');
    await act(async () => button('Code per E-Mail senden').click());
    expect(requestStepUpEmail).toHaveBeenCalledWith('de');
    expect(button('Code erneut senden').disabled).toBe(true);
    await act(async () => setInput('123456'));
    await act(async () =>
      host
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(redeemStepUpEmail).toHaveBeenCalledWith('123456');
    expect(registerPasskey).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Passkey hinzugefügt.');
    expect(host.textContent).not.toContain('Identität bestätigen');
    expect(signOut).not.toHaveBeenCalled();
  });

  it('keeps invalid proof inline and resumes using an existing passkey', async () => {
    vi.mocked(registerPasskey).mockRejectedValueOnce(
      new Error('expired', { cause: 'reauthentication_required' }),
    );
    vi.mocked(redeemStepUpEmail).mockRejectedValueOnce(new Error('invalid'));
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    await act(async () => button('Passkey hinzufügen').click());
    await act(async () => button('Code per E-Mail senden').click());
    await act(async () => setInput('000000'));
    await act(async () =>
      host
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(host.textContent).toContain('Bestätigung fehlgeschlagen');
    expect(registerPasskey).toHaveBeenCalledTimes(1);
    await act(async () => button('Mit vorhandenem Passkey bestätigen').click());
    expect(confirmStepUpPasskey).toHaveBeenCalledOnce();
    expect(registerPasskey).toHaveBeenCalledTimes(2);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('can cancel the interrupted registration without navigation', async () => {
    vi.mocked(registerPasskey).mockRejectedValueOnce(
      new Error('reauthentication_required'),
    );
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    await act(async () => button('Passkey hinzufügen').click());
    await act(async () => button('Abbrechen').click());
    expect(host.textContent).not.toContain('Identität bestätigen');
    expect(registerPasskey).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('shows ordinary registration failures without a success notice', async () => {
    vi.mocked(registerPasskey).mockRejectedValueOnce(new Error('cancelled'));
    await act(async () => root.render(<SecuritySettings />));
    await flush();
    await act(async () => button('Passkey hinzufügen').click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Das hat nicht geklappt',
    );
    expect(host.querySelector('.nb-app-notice-success')).toBeNull();
  });
});
