// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAuthClient, type AuthClient } from '../../auth.js';
import { SetupPage } from './SetupPage.js';

const token = 'T'.repeat(32);
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const verify = vi.fn();
const client = {
  restoreAdminSession: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  getAdminIdentity: () => null,
  adminFetch: vi.fn(),
  emailCode: { requestEmailCode: vi.fn(), verifyEmailCode: verify },
} satisfies AuthClient;
const config = (value: unknown) =>
  vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(value), { status: 200 }));
const setValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.localStorage.setItem('nennbox.auth.locale', 'de');
  configureAuthClient(client);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  configureAuthClient(null);
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
});

describe('first-start setup page', () => {
  it('takes the token from the fragment, removes it from the URL and passes it with the code', async () => {
    vi.stubGlobal('fetch', config({ setup: true }));
    window.history.replaceState(null, '', `/setup#token=${token}`);
    verify.mockResolvedValue('invalid'); // jsdom cannot navigate
    await act(async () => root.render(<SetupPage />));
    expect(window.location.hash).toBe('');
    expect(container.textContent).toContain('Ersteinrichtung');
    expect(container.querySelector('input[name=email]')).toBeTruthy();
    client.emailCode.requestEmailCode.mockResolvedValue(undefined);
    await act(async () =>
      setValue(container.querySelector('input[name=email]')!, 'a@example.test'),
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((b) => b.textContent === 'Weiter')!
        .click(),
    );
    await act(async () =>
      setValue(container.querySelector('input[name=code]')!, '123456'),
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((b) => b.textContent === 'Anmelden')!
        .click(),
    );
    expect(verify).toHaveBeenCalledWith(
      'a@example.test',
      '123456',
      token,
      true,
    );
  });

  it.each([32, 200])(
    'accepts a %i-character URL-safe token entered manually',
    async (length) => {
      vi.stubGlobal('fetch', config({ setup: true }));
      await act(async () => root.render(<SetupPage />));
      const value = 'aZ09_-'.repeat(34).slice(0, length);
      await act(async () =>
        setValue(container.querySelector('input[name=setup-token]')!, value),
      );
      await act(async () =>
        container
          .querySelector('button[type=submit]')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true })),
      );
      expect(container.querySelector('input[name=email]')).toBeTruthy();
    },
  );

  it.each([
    'S'.repeat(31),
    'S'.repeat(201),
    'S'.repeat(32) + '+/=',
    'S'.repeat(32) + ' ',
    'S'.repeat(32) + '\n',
    'S'.repeat(32) + 'ä',
  ])(
    'rejects a fragment token outside the configured contract (%#)',
    async (value) => {
      vi.stubGlobal('fetch', config({ setup: true }));
      window.history.replaceState(
        null,
        '',
        `/setup#token=${encodeURIComponent(value)}`,
      );
      await act(async () => root.render(<SetupPage />));
      expect(window.location.hash).toBe('');
      expect(container.querySelector('input[name=setup-token]')).toBeTruthy();
      expect(container.querySelector('input[name=email]')).toBeNull();
    },
  );

  it('asks for the code when there is no fragment and hides setup once closed', async () => {
    vi.stubGlobal('fetch', config({ setup: true }));
    await act(async () => root.render(<SetupPage />));
    expect(container.querySelector('input[name=setup-token]')).toBeTruthy();
    await act(async () => root.render(<div />));
    vi.stubGlobal('fetch', config({}));
    await act(async () => root.render(<SetupPage />));
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'nicht (mehr) verfügbar',
    );
  });
});

const setArea = (area: HTMLTextAreaElement, value: string) => {
  Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value',
  )!.set!.call(area, value);
  area.dispatchEvent(new Event('input', { bubbles: true }));
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const click = (label: string) =>
  [...container.querySelectorAll('button')]
    .find((b) => b.textContent === label)!
    .click();

/** Signs the administrator in through the assistant and returns at the club step. */
async function signIn() {
  vi.stubGlobal('fetch', config({ setup: true }));
  window.history.replaceState(null, '', `/setup#token=${token}`);
  verify.mockResolvedValue('authenticated');
  client.emailCode.requestEmailCode.mockResolvedValue(undefined);
  await act(async () => root.render(<SetupPage />));
  await act(async () =>
    setValue(container.querySelector('input[name=email]')!, 'a@example.test'),
  );
  await act(async () => click('Weiter'));
  await act(async () =>
    setValue(container.querySelector('input[name=code]')!, '123456'),
  );
  await act(async () => click('Anmelden'));
}

describe('first-start assistant after the account exists', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('waits for saved club details before allowing edits', async () => {
    let resolveClub!: (response: Response) => void;
    client.adminFetch.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveClub = resolve;
      }),
    );
    await signIn();
    expect(container.querySelector('[role=status]')?.textContent).toContain(
      'Vereinsdaten werden geladen',
    );
    expect(container.querySelector('input[name=club-name]')).toBeNull();
    await act(async () => resolveClub(json({ name: 'Alter Verein' })));
    const name = container.querySelector<HTMLInputElement>(
      'input[name=club-name]',
    )!;
    expect(name.value).toBe('Alter Verein');
    await act(async () => setValue(name, 'Neuer Verein'));
    expect(name.value).toBe('Neuer Verein');
  });

  it('asks for the club details, validates them and stores them', async () => {
    client.adminFetch.mockImplementation(async (_url, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? json({})
        : json({
            name: 'NENNBOX',
            address: null,
            imprintUrl: null,
            privacyUrl: null,
          }),
    );
    await signIn();
    expect(container.textContent).toContain('Dein Verein');
    expect(
      container.querySelector('li[aria-current=step]')?.textContent,
    ).toContain('Verein');
    const name = container.querySelector<HTMLInputElement>(
      'input[name=club-name]',
    )!;
    expect(name.value).toBe('');
    await act(async () => click('Speichern und weiter'));
    expect(container.textContent).toContain(
      'Bitte gib den Namen des Vereins an.',
    );
    await act(async () => setValue(name, 'MSC Beispiel e. V.'));
    await act(async () =>
      setValue(
        container.querySelector('input[name=club-imprint]')!,
        'kein link',
      ),
    );
    await act(async () => click('Speichern und weiter'));
    expect(container.textContent).toContain('keine gültige Webadresse');
    await act(async () =>
      setValue(
        container.querySelector('input[name=club-imprint]')!,
        'https://msc.example/impressum',
      ),
    );
    await act(async () =>
      setArea(
        container.querySelector('textarea[name=club-address]')!,
        'Ring 1, 12345 Ort',
      ),
    );
    await act(async () => click('Speichern und weiter'));
    const patch = client.adminFetch.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
    )!;
    expect(JSON.parse(String((patch[1] as RequestInit).body))).toEqual({
      name: 'MSC Beispiel e. V.',
      address: 'Ring 1, 12345 Ort',
      imprintUrl: 'https://msc.example/impressum',
      privacyUrl: null,
    });
    expect(container.textContent).toContain('E-Mail-Versand prüfen');
  });

  it('explains a failed test mail in plain words and confirms a working one', async () => {
    client.adminFetch.mockImplementation(async (url, init?: RequestInit) => {
      if (String(url) === '/admin/setup/mail-test') {
        const body = JSON.parse(String(init?.body));
        expect(body).toMatchObject({ to: 'a@example.test', locale: 'de' });
        return json(mailResults.shift()!);
      }
      return init?.method === 'PATCH' ? json({}) : json({ name: 'X' });
    });
    const mailResults: unknown[] = [
      { ok: false, code: 'auth', detail: '535 Authentication failed' },
      { ok: true },
    ];
    await signIn();
    await act(async () =>
      setValue(container.querySelector('input[name=club-name]')!, 'Club'),
    );
    await act(async () => click('Speichern und weiter'));
    expect(
      container.querySelector<HTMLInputElement>('input[name=test-mail-to]')!
        .value,
    ).toBe('a@example.test');
    await act(async () => click('Testmail senden'));
    const alert = container.querySelector('[role=alert]')!;
    expect(alert.textContent).toContain('SMTP_USER');
    expect(alert.textContent).toContain('535 Authentication failed');
    expect(container.textContent).toContain('Trotzdem weiter');
    await act(async () => click('Noch einmal senden'));
    expect(container.textContent).toContain(
      'Die Testmail ist unterwegs an a@example.test',
    );
    expect(container.textContent).toContain('Weiter zur Prüfung');
  });

  it('resumes after a reload once the account exists', async () => {
    window.sessionStorage.setItem('nennbox.setup.stage', 'mail');
    vi.stubGlobal('fetch', config({}));
    client.adminFetch.mockResolvedValue(json({ role: 'admin' }));
    await act(async () => root.render(<SetupPage />));
    expect(container.textContent).toContain('E-Mail-Versand prüfen');
  });

  it('stays closed after setup without a signed-in assistant session', async () => {
    vi.stubGlobal('fetch', config({}));
    await act(async () => root.render(<SetupPage />));
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'nicht (mehr) verfügbar',
    );
  });

  it('lets the operator test mail with the setup code before any administrator exists', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(
        String(url) === '/auth/setup/mail-test' && init
          ? json({ ok: false, code: 'connection_refused' })
          : json({ setup: true }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState(null, '', `/setup#token=${token}`);
    await act(async () => root.render(<SetupPage />));
    await act(async () =>
      setValue(
        container.querySelector('input[name=test-mail-to]')!,
        'b@example.test',
      ),
    );
    await act(async () => click('Testmail senden'));
    const call = fetchMock.mock.calls.find(
      ([url]) => url === '/auth/setup/mail-test',
    )!;
    expect(
      JSON.parse(String((call[1] as RequestInit | undefined)?.body)),
    ).toMatchObject({
      token,
      to: 'b@example.test',
    });
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'SMTP_PORT',
    );
  });

  it('speaks English when asked to', async () => {
    window.localStorage.setItem('nennbox.auth.locale', 'en');
    vi.stubGlobal('fetch', config({ setup: true }));
    await act(async () => root.render(<SetupPage />));
    expect(container.textContent).toContain('First-time setup');
    expect(container.textContent).toContain('Email delivery');
  });
});

describe('first-start review', () => {
  it('keeps the unauthenticated phone on a read-only computer hint', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    vi.stubGlobal('fetch', config({ setup: true }));
    await act(async () => root.render(<SetupPage />));
    expect(container.textContent).toContain('Am Computer einrichten');
    expect(container.querySelector('input')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('nav')).toBeNull();
  });

  beforeEach(() => window.sessionStorage.clear());

  it('reuses the existing mobile hint for the authenticated assistant', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    window.sessionStorage.setItem('nennbox.setup.stage', 'mail');
    vi.stubGlobal('fetch', config({}));
    client.adminFetch.mockResolvedValue(json({ role: 'admin' }));
    await act(async () => root.render(<SetupPage />));
    expect(container.textContent).toContain('Am Computer einrichten');
    // The device hint reuses the card frame, not the interactive assistant.
    expect(container.querySelector('.nb-setup-device-hint')).not.toBeNull();
    expect(container.querySelector('progress')).toBeNull();
    expect(container.querySelector('input[name=test-mail-to]')).toBeNull();
    expect(container.querySelector('nav')).toBeNull();
  });

  it.each([true, false])(
    'shows an honest mail result on review (sent=%s)',
    async (sent) => {
      window.sessionStorage.setItem('nennbox.setup.stage', 'mail');
      vi.stubGlobal('fetch', config({}));
      client.adminFetch.mockImplementation(async (url) =>
        String(url) === '/admin/setup/mail-test'
          ? json(sent ? { ok: true } : { ok: false, code: 'auth' })
          : json({ role: 'admin' }),
      );
      await act(async () => root.render(<SetupPage />));
      expect(container.querySelector('nav')?.textContent).toBe(
        '✓Zugang✓VereinE-MailPrüfen',
      );
      expect(container.querySelector('progress')?.value).toBe(3);
      await act(async () =>
        setValue(
          container.querySelector('input[name=test-mail-to]')!,
          'admin@example.test',
        ),
      );
      await act(async () => click('Testmail senden'));
      expect(container.querySelectorAll('.nb-app-btn-primary')).toHaveLength(1);
      await act(async () =>
        click(sent ? 'Weiter zur Prüfung' : 'Trotzdem weiter'),
      );
      expect(container.querySelector('[aria-current=step]')?.textContent).toBe(
        'Prüfen',
      );
      expect(container.querySelector('progress')?.value).toBe(4);
      expect(container.textContent).toContain(
        sent
          ? 'Mailversand erfolgreich getestet'
          : 'Mailversand nicht bestätigt',
      );
      expect(container.textContent).toContain('Veranstaltung einrichten');
      if (!sent)
        expect(container.querySelector('.nb-app-notice-success')).toBeNull();
      await act(async () => click('Zurück zum Mailtest'));
      expect(
        container.querySelector('input[name=test-mail-to]'),
      ).not.toBeNull();
    },
  );
});
