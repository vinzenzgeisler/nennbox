import { describe, expect, it } from 'vitest';
import {
  defaultEntryStatusDimensionConfig,
  defaultEntryWorkflow,
  defaultWaiverMode,
  legacyWaiverMode,
  isUntrackedWaiver,
  projectEntryStatuses,
  waiverDueNow,
  type WaiverPolicy,
} from './index.js';

const project = (waiverStatus: string, waiverPolicy?: WaiverPolicy) =>
  projectEntryStatuses({
    workflow: defaultEntryWorkflow,
    acceptanceStatus: 'pending',
    paymentStatus: 'open',
    technicalStatus: 'pending',
    waiverStatus,
    emailStatus: 'verified',
    config: defaultEntryStatusDimensionConfig,
    ...(waiverPolicy ? { waiverPolicy } : {}),
  });
const waiver = (projection: ReturnType<typeof project>) =>
  projection.dimensions.find(({ key }) => key === 'waiver')!;

describe('waiver mode', () => {
  it('keeps the previous behaviour without a policy and for advance; new events default to on_site', () => {
    expect(legacyWaiverMode).toBe('advance');
    expect(defaultWaiverMode).toBe('on_site');
    for (const policy of [
      undefined,
      { mode: 'advance', dueNow: false },
    ] as const) {
      const projection = project('f_pending', policy);
      expect(waiver(projection)).toMatchObject({
        meaning: 'missing',
        required: true,
        nextAction: { key: 'waiver:f_signed' },
      });
      expect(waiver(projection).deferred).toBeUndefined();
      expect(projection.documents).toEqual({ complete: 0, total: 3 });
    }
  });

  it('does not count an on-site waiver as missing before the event day', () => {
    const projection = project('f_pending', { mode: 'on_site', dueNow: false });
    expect(waiver(projection)).toMatchObject({
      meaning: 'in_progress',
      deferred: true,
      nextAction: null,
    });
    expect(projection.documents).toEqual({ complete: 0, total: 2 });
  });

  it('counts an on-site waiver as missing from the event day on', () => {
    const projection = project('f_pending', { mode: 'on_site', dueNow: true });
    expect(waiver(projection)).toMatchObject({ meaning: 'missing' });
    expect(waiver(projection).deferred).toBeUndefined();
    expect(projection.documents).toEqual({ complete: 0, total: 3 });
  });

  it('keeps a received on-site waiver done and counted', () => {
    const projection = project('f_signed', { mode: 'on_site', dueNow: false });
    expect(waiver(projection)).toMatchObject({ meaning: 'done' });
    expect(projection.documents).toEqual({ complete: 1, total: 3 });
  });

  it('does not track the waiver at all when off', () => {
    const projection = project('f_pending', { mode: 'off', dueNow: true });
    expect(waiver(projection)).toMatchObject({
      meaning: 'not_relevant',
      required: false,
      nextAction: null,
    });
    expect(isUntrackedWaiver(waiver(projection))).toBe(true);
    expect(projection.documents).toEqual({ complete: 0, total: 2 });
  });

  it('becomes due on the first event day only in on-site mode', () => {
    expect(waiverDueNow('on_site', '2026-06-05', '2026-06-04')).toBe(false);
    expect(waiverDueNow('on_site', '2026-06-05', '2026-06-05')).toBe(true);
    expect(waiverDueNow('advance', '2026-06-05', '2026-01-01')).toBe(true);
    expect(waiverDueNow('off', '2026-06-05', '2026-06-06')).toBe(false);
  });
});
