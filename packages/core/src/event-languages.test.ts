import { describe, expect, it, vi } from 'vitest';
import { validateEventInput } from './event-validation.js';
import { validateClass } from './event-class-validation.js';
import {
  createEvent,
  updateEvent,
  type Event,
  type EventRepository,
} from './events.js';
import { createRequestContext, organizationId } from './index.js';

const input = {
  slug: 'language-core',
  name: 'Original',
  startsOn: '2030-06-01',
  endsOn: '2030-06-02',
};
const current: Event = {
  ...input,
  id: 'event',
  organizationId: organizationId('org'),
  status: 'draft',
  registrationOpensAt: null,
  registrationClosesAt: null,
  openedAt: null,
  closedAt: null,
  archivedAt: null,
};
const ctx = createRequestContext({
  deploymentMode: 'community',
  organizationId: current.organizationId,
  permissions: new Set(['event:write']),
  capabilities: new Set(),
  correlationId: 'event-languages',
});

describe('event language validation outside HTTP', () => {
  it('accepts legacy input and an explicit four-language configuration', () => {
    expect(() => validateEventInput(input)).not.toThrow();
    expect(() =>
      validateEventInput({ ...input, languages: ['de', 'en', 'cs', 'pl'] }),
    ).not.toThrow();
    expect(() => validateEventInput({ name: 'Changed' }, true)).not.toThrow();
  });
  it.each([[], ['de', 'de'], ['fr'], [null]])(
    'rejects invalid lists before the repository %j',
    async (...languages) => {
      const create = vi.fn();
      const events = { create } as unknown as EventRepository;
      await expect(
        createEvent(ctx, { ...input, languages } as never, { events }),
      ).rejects.toThrow('Invalid event languages');
      expect(create).not.toHaveBeenCalled();
    },
  );
  it('rejects invalid translation metadata on event and class writes', () => {
    expect(() =>
      validateEventInput(
        { translations: { name: { en: { text: 'Unmarked' } } } } as never,
        true,
      ),
    ).toThrow('Invalid event translations');
    expect(() =>
      validateClass(
        { translations: { en: { status: 'reviewed', text: '' } } },
        true,
      ),
    ).toThrow('Invalid class translations');
    expect(() =>
      validateClass({ translations: { cs: { status: 'missing' } } }, true),
    ).not.toThrow();
  });
  it('validates patches and preserves omitted language configuration', async () => {
    const stored: Event = { ...current, languages: ['de', 'pl'] };
    const update = vi.fn(async () => stored);
    const events = {
      getById: async () => stored,
      update,
    } as unknown as EventRepository;
    await expect(
      updateEvent(ctx, current.id, { languages: [] }, { events }),
    ).rejects.toThrow('Invalid event languages');
    expect(update).not.toHaveBeenCalled();
    await updateEvent(ctx, current.id, { name: 'Updated' }, { events });
    expect(update).toHaveBeenCalledWith(ctx, current.id, { name: 'Updated' });
  });
});
