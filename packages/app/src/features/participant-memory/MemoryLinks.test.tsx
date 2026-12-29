// @vitest-environment jsdom
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { ParticipantMemoryPage } from './ParticipantMemoryPage.js';
import {
  vehicle,
  management,
  offer,
  response,
  fetchMock,
  click,
  render,
  container,
} from './memoryTestHarness.js';

describe('memory mail routes', () => {
  it('never reads an older session when a new bearer is invalid', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory?event=race#token=' + 'b'.repeat(43),
    );
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({}, 404)
        : response(management),
    );
    await render(
      <ParticipantMemoryPage
        organizationId={vehicle}
        organizationName="MSC Bergland"
      />,
    );
    expect(container.textContent).toContain('Link nicht verfügbar');
    expect(container.textContent).not.toContain('Meine Fahrzeuge');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/public/participant-memory/redeem',
    ]);
  });
  it('offers a real retry for transient redeem failures without showing older data', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory#token=' + 'c'.repeat(43),
    );
    let redeems = 0;
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({}, ++redeems === 1 ? 503 : 200)
        : response(management),
    );
    await render(
      <ParticipantMemoryPage
        organizationId={vehicle}
        organizationName="MSC Bergland"
      />,
    );
    expect(container.textContent).toContain('Zugang gerade nicht erreichbar');
    expect(fetchMock.mock.calls).toHaveLength(1);
    await click('Erneut versuchen');
    expect(redeems).toBe(2);
    expect(container.textContent).toContain('Meine Fahrzeuge');
  });
  it('removes the bearer from history and never deletes automatically on link opening', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory/delete#token=' + 'a'.repeat(43),
    );
    fetchMock.mockResolvedValue(response({ deleted: true }));
    await render(
      <ParticipantMemoryPage
        organizationId={vehicle}
        organizationName="MSC Bergland"
      />,
    );
    expect(location.hash).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
    await click('Löschen und widerrufen');
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/public/participant-memory/delete',
    );
    expect(container.textContent).toContain('Gespeicherte Angaben gelöscht');
  });
  it('redeems an access link once under StrictMode before showing any remembered data', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory#token=' + 'a'.repeat(43),
    );
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({ authenticated: true })
        : String(url).endsWith('/manage')
          ? response(management)
          : response(offer),
    );
    await render(
      <StrictMode>
        <ParticipantMemoryPage
          organizationId={vehicle}
          organizationName="MSC Bergland"
          eventSlug="race"
        />
      </StrictMode>,
    );
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/redeem')),
    ).toHaveLength(1);
    expect(location.hash).toBe('');
    expect(container.textContent).toContain(
      'Daten von Bergpreis 2026 übernehmen?',
    );
  });
});
