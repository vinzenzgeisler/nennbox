// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { MemorySettings } from './MemorySettings.js';
import { MemoryAccess } from './MemoryAccess.js';
import {
  vehicle,
  consent,
  management,
  response,
  fetchMock,
  button,
  click,
  render,
  container,
} from './memoryTestHarness.js';

describe('participant memory settings', () => {
  it('requires an unchecked own-purpose consent and sends exactly its displayed wording version', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/manage')
        ? response(management)
        : response({ granted: true }),
    );
    await render(<MemorySettings locale="de" />);
    expect(button('Einwilligung speichern').disabled).toBe(true);
    expect(container.textContent).toContain('730 Tage seit letzter Nutzung');
    await act(async () =>
      container
        .querySelector<HTMLInputElement>('input[type=checkbox]')!
        .click(),
    );
    await click('Einwilligung speichern');
    const request = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/consent'),
    )!;
    expect(JSON.parse(String(request[1]!.body))).toEqual({
      wordingVersion: 'v1',
    });
    expect(container.textContent).toContain('Einwilligung gespeichert.');
  });
  it('asks anew when wording changes and does not silently retain the old tick', async () => {
    let reads = 0;
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/manage')
        ? response({
            ...management,
            consent: {
              ...consent,
              wordingVersion: ++reads === 1 ? 'v1' : 'v2',
            },
          })
        : response({}, 409),
    );
    await render(<MemorySettings locale="de" />);
    await act(async () =>
      container
        .querySelector<HTMLInputElement>('input[type=checkbox]')!
        .click(),
    );
    await click('Einwilligung speichern');
    expect(container.textContent).toContain('der Wortlaut hat sich geändert');
    expect(
      container.querySelector<HTMLInputElement>('input[type=checkbox]')!
        .checked,
    ).toBe(false);
    expect(button('Einwilligung speichern').disabled).toBe(true);
  });
  it('requires deletion confirmation, preserves data on failure and shows success only after the server confirms', async () => {
    let deleted = false;
    let fail = true;
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/manage'))
        return response(
          deleted
            ? management
            : {
                ...management,
                consent: { ...consent, granted: true },
                vehicles: [
                  { id: vehicle, label: 'Yamaha TZ 250', description: '1981' },
                ],
              },
        );
      if (fail) return response({}, 503);
      deleted = true;
      return response({ revoked: true });
    });
    await render(<MemorySettings locale="de" />);
    await click('Gespeicherte Angaben löschen');
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/revoke')),
    ).toHaveLength(0);
    await click('Löschen und widerrufen');
    expect(container.textContent).toContain('Yamaha TZ 250');
    expect(container.textContent).toContain(
      'keine erfolgreiche Löschung bestätigt',
    );
    fail = false;
    await click('Löschen und widerrufen');
    expect(container.textContent).not.toContain('Yamaha TZ 250');
    expect(container.textContent).toContain('Gespeicherte Angaben gelöscht.');
  });
  it('renders the same neutral request answer without a shared-address or known-person hint', async () => {
    fetchMock.mockResolvedValue(response({ accepted: true }));
    await render(<MemoryAccess locale="de" />);
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(container.textContent).toContain(
      'Die Antwort ist für alle Adressen gleich',
    );
    expect(container.textContent).not.toMatch(
      /bekannt|gemeinsam genutzt|andere Person gefunden/,
    );
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init!.body))).toEqual({ email: '', locale: 'de' });
  });
});
