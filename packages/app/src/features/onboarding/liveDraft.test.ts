import { expect, it, vi, beforeEach } from 'vitest';
import { templateDraft } from './liveDraft.js';
import { initialState } from '../event-setup/eventSetupState.js';
import { saveLiveDraft } from './saveLiveDraft.js';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { createEventSetup } from '../event-setup/createEventSetup.js';
import {
  loadEvent,
  listEvents,
  request,
  type SetupDraft,
} from '../event-setup/eventSetupApi.js';
import { saveRecipient } from '../event-setup/eventRecipientApi.js';
vi.mock('../event-setup/createEventSetup.js', () => ({
  createEventSetup: vi.fn(),
}));
vi.mock('../event-setup/eventSetupApi.js', () => ({
  loadEvent: vi.fn(),
  listEvents: vi.fn(),
  request: vi.fn(),
}));
vi.mock('../event-setup/eventRecipientApi.js', () => ({
  saveRecipient: vi.fn(),
}));
beforeEach(() => vi.resetAllMocks());
const event = {
  id: 'real',
  name: 'Treffen',
  slug: 'treffen',
  startsOn: '2027-01-01',
  endsOn: '2027-01-01',
  status: 'draft' as const,
};
const draft = (): SetupDraft => ({
  ...initialState().draft,
  name: event.name,
  slug: event.slug,
  startsOn: event.startsOn,
  endsOn: event.endsOn,
  accountName: 'Verein',
  iban: 'DE89370400440532013000',
});
it('templates only setup configuration, resetting IDs, dates, closures and bank data', () => {
  const source = {
    ...initialState().draft,
    id: 'old',
    languages: ['en', 'cs'] as NonNullable<SetupDraft['languages']>,
    name: 'Old',
    slug: 'old',
    startsOn: '2026-01-01',
    registrationClosesAt: '2026-01-01T12:00',
    status: 'archived' as const,
    accountName: 'Do not copy',
    iban: 'private',
    organizerName: 'MSC',
    classes: [
      {
        id: 'old-class',
        name: 'Offene Klasse',
        code: 'OFFEN',
        fee: '25,50',
        vehicleType: 'car' as const,
        maxParticipants: 20,
        closed: true,
        earlyBirdDeadline: '2026-01-01',
      },
    ],
  };
  const next = templateDraft(source);
  expect(next).toMatchObject({
    name: '',
    slug: '',
    startsOn: '',
    endsOn: '',
    organizerName: 'MSC',
    accountName: '',
    languages: ['en', 'cs'],
    iban: '',
    classes: [
      {
        name: 'Offene Klasse',
        code: 'OFFEN',
        fee: '25,50',
        maxParticipants: 20,
      },
    ],
  });
  expect(next.id).toBeUndefined();
  expect(next.languages).not.toBe(source.languages);
  expect(next.registrationClosesAt).toBeUndefined();
  expect(next.classes[0]).not.toHaveProperty('id');
  expect(next.classes[0]).not.toHaveProperty('closed');
  expect(next.classes[0]).not.toHaveProperty('earlyBirdDeadline');
});
it('remembers creation before a payment failure and retries without another create', async () => {
  vi.mocked(createEventSetup).mockResolvedValue(event);
  vi.mocked(saveRecipient)
    .mockRejectedValueOnce(new Error('Bank unavailable'))
    .mockResolvedValue({ recipient: null });
  vi.mocked(loadEvent).mockResolvedValue(event);
  let id: string | undefined;
  const remember = vi.fn((created) => {
    id = created.id;
  });
  const first = draft();
  delete first.id;
  await expect(
    saveLiveDraft(first, defaultRegistrationFormConfig.payments, remember),
  ).rejects.toThrow('Bank unavailable');
  expect(id).toBe('real');
  await saveLiveDraft(
    { ...first, id: id! },
    defaultRegistrationFormConfig.payments,
    remember,
  );
  expect(createEventSetup).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    '/admin/events/real/registration-form-config',
    expect.anything(),
    expect.objectContaining({ method: 'PUT' }),
  );
});
it('recovers a committed event after a lost response', async () => {
  vi.mocked(createEventSetup).mockRejectedValue(new TypeError('Network lost'));
  vi.mocked(listEvents).mockResolvedValue([event]);
  vi.mocked(loadEvent).mockResolvedValue(event);
  const first = draft();
  delete first.id;
  const remember = vi.fn();
  expect(
    await saveLiveDraft(
      first,
      defaultRegistrationFormConfig.payments,
      remember,
    ),
  ).toEqual(event);
  expect(remember).toHaveBeenCalledWith(event);
  expect(createEventSetup).toHaveBeenCalledTimes(1);
});
it('does not adopt an existing event following a rejected create', async () => {
  vi.mocked(createEventSetup).mockRejectedValue(
    Object.assign(new Error('Forbidden'), { status: 403 }),
  );
  const first = draft();
  delete first.id;
  await expect(
    saveLiveDraft(first, defaultRegistrationFormConfig.payments, vi.fn()),
  ).rejects.toThrow('Forbidden');
  expect(listEvents).not.toHaveBeenCalled();
  expect(saveRecipient).not.toHaveBeenCalled();
});
