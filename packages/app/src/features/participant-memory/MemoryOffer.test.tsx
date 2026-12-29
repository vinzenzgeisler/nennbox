// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryOffer } from './MemoryOffer.js';
import { memoryDraft } from './memoryDraft.js';
import {
  vehicle,
  document,
  entry,
  offer,
  response,
  fetchMock,
  click,
  render,
  container,
} from './memoryTestHarness.js';

describe('participant memory offer', () => {
  it('never takes automatically; shows separate masked previews and sends only selected safe fields', async () => {
    const use = vi.fn();
    fetchMock.mockResolvedValue(
      response({
        driver: { firstName: 'Paul' },
        vehicles: [],
        passenger: { firstName: 'NO' },
      }),
    );
    await render(
      <MemoryOffer
        view={offer}
        locale="de"
        eventSlug="race"
        onUse={use}
        onSkip={() => {}}
      />,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('••••1234');
    expect(container.textContent).not.toContain('PRIVATE');
    for (const input of container.querySelectorAll<HTMLInputElement>(
      'input[type=checkbox]',
    )) {
      if (input.closest('label')!.textContent !== 'Vorname')
        await act(async () => input.click());
    }
    await click('Ausgewählte Angaben übernehmen');
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      eventSlug: 'race',
      driver: ['firstName'],
      vehicles: [],
      documents: [],
    });
    expect(use.mock.calls[0]![0]).toMatchObject({
      firstName: 'Paul',
      bloodGroup: '',
      accepted: {},
      vehicles: [],
    });
  });
  it('selects a specific vehicle even beyond the first eight and hides unsupported form controls', async () => {
    const vehicles = Array.from({ length: 9 }, (_, index) => ({
      id: '10000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
      label: 'Vehicle ' + (index + 1),
      fields: [
        { key: 'make', preview: 'Make ' + (index + 1) },
        { key: 'vin', preview: 'UNSUPPORTED' },
      ],
    }));
    fetchMock.mockResolvedValue(response({ driver: {}, vehicles: [] }));
    await render(
      <MemoryOffer
        view={{ ...offer, offer: { ...offer.offer!, vehicles } }}
        locale="de"
        eventSlug="race"
        selectedVehicle={vehicles[8]!.id}
        onUse={() => {}}
        onSkip={() => {}}
      />,
    );
    expect(container.textContent).toContain('Vehicle 9');
    expect(container.textContent).not.toContain('Vehicle 1');
    expect(container.textContent).not.toContain('UNSUPPORTED');
    await click('Ausgewählte Angaben übernehmen');
    expect(
      JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)).vehicles,
    ).toEqual([{ id: vehicles[8]!.id, fields: ['make'] }]);
  });
  it('only offers document selection with an explicit target and binds each selected reference to it', async () => {
    fetchMock.mockResolvedValue(
      response({
        driver: {},
        vehicles: [],
        documents: [{ id: document, entryId: entry, entryDocumentId: entry }],
      }),
    );
    await render(
      <MemoryOffer
        view={offer}
        locale="de"
        eventSlug="race"
        entryId={entry}
        onUse={() => {}}
        onSkip={() => {}}
      />,
    );
    for (const input of container.querySelectorAll<HTMLInputElement>(
      'input[type=checkbox]',
    ))
      await act(async () => input.click());
    await click('Ausgewählte Angaben übernehmen');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body.documents).toEqual([{ id: document, entryId: entry }]);
    expect(container.textContent).toContain(
      'Ausgewählte Unterlagen übernommen',
    );
  });
  it('does not copy health, third-party data, old consents, class or number into a new form', () => {
    const draft = memoryDraft({
      driver: {
        firstName: 'Paul',
        bloodGroup: 'A+',
        emergencyContactPhone: 'PRIVATE',
      },
      vehicles: [
        {
          id: vehicle,
          values: {
            make: 'Yamaha',
            passengerFirstName: 'PRIVATE',
            requestedStartNumber: '99',
            classId: 'old',
          },
        },
      ],
    });
    expect(draft).toMatchObject({
      firstName: 'Paul',
      bloodGroup: '',
      emergencyContactPhone: '',
      accepted: {},
      email: '',
    });
    expect(draft.vehicles[0]).toMatchObject({
      make: 'Yamaha',
      passengerFirstName: '',
      requestedStartNumber: '',
      classId: '',
    });
    expect(JSON.stringify(draft)).not.toContain('PRIVATE');
  });
});
