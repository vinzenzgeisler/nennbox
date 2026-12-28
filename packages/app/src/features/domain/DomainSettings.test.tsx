// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAuthClient, type AuthClient } from '../../auth.js';
import {
  DomainSettings,
  domainAdvice,
  type DomainStatus,
} from './DomainSettings.js';

const healthy: DomainStatus = {
  domain: 'nennen.msc.example',
  canonicalBaseUrl: 'https://nennen.msc.example',
  canonicalMatches: true,
  dns: { status: 'resolved', a: ['203.0.113.7'], aaaa: [] },
  serverAddresses: [],
  pointsHere: 'yes',
  addressMatch: 'unknown',
  reachability: { status: 'ok' },
  certificate: {
    status: 'valid',
    issuer: "Let's Encrypt",
    validTo: '2027-03-01T00:00:00.000Z',
  },
  local: false,
};
const adminFetch = vi.fn();
const client = {
  restoreAdminSession: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  getAdminIdentity: () => null,
  adminFetch,
} satisfies AuthClient;
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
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
  vi.clearAllMocks();
});
const show = async (status: DomainStatus) => {
  adminFetch.mockResolvedValue(new Response(JSON.stringify(status)));
  await act(async () => root.render(<DomainSettings />));
};

describe('domain settings', () => {
  it('shows a healthy domain and explains that changing it is an .env edit', async () => {
    await show(healthy);
    expect(container.querySelector('.nb-app-view')).not.toBeNull();
    expect(container.querySelectorAll('.nb-app-section-card')).toHaveLength(2);
    expect(container.querySelectorAll('.nb-app-value-row')).toHaveLength(5);
    const text = container.textContent ?? '';
    expect(text).toContain('nennen.msc.example');
    expect(text).toContain('203.0.113.7');
    expect(text).toContain('Alles in Ordnung');
    expect(text).toContain('Gültig bis 01.03.2027');
    expect(text).toContain('NENNBOX_DOMAIN=');
    expect(text).toContain('docker compose up -d');
    expect(text).not.toContain('So geht es weiter');
  });

  it('tells the operator what to do when there is no DNS record', async () => {
    await show({
      ...healthy,
      dns: { status: 'unresolved', a: [], aaaa: [] },
      pointsHere: 'no',
      reachability: { status: 'skipped' },
      certificate: { status: 'skipped' },
    });
    const text = container.textContent ?? '';
    expect(text).toContain('Kein A- oder AAAA-Eintrag gefunden');
    expect(text).toContain('A-Record für nennen.msc.example');
    expect(text).not.toContain('Alles in Ordnung');
  });

  it('re-checks on demand and reports a failure to load', async () => {
    await show(healthy);
    adminFetch.mockResolvedValue(new Response('{}', { status: 500 }));
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Erneut prüfen')!
        .click(),
    );
    expect(adminFetch).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'konnte nicht geladen werden',
    );
  });

  it('gives advice per situation', () => {
    expect(
      domainAdvice({
        ...healthy,
        pointsHere: 'no',
        reachability: { status: 'other_server' },
      }).join(' '),
    ).toContain('anderen Server');
    expect(
      domainAdvice({
        ...healthy,
        certificate: { status: 'missing', reason: 'ECONNREFUSED' },
      }).join(' '),
    ).toContain('Zertifikat');
    expect(
      domainAdvice({ ...healthy, canonicalMatches: false }).join(' '),
    ).toContain('CANONICAL_BASE_URL');
    expect(
      domainAdvice({ ...healthy, domain: 'localhost', local: true }),
    ).toEqual([]);
  });
});
