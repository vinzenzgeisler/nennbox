import { expect, it, vi } from 'vitest';
import { createPasskeyRejectionAudit } from './staff-passkey-rejections.js';
it('aggregates early rejections and limits with bounded PII-free output', () => {
  let now = 1;
  const emit = vi.fn();
  const audit = createPasskeyRejectionAudit(emit, () => now);
  audit('rejected');
  for (let i = 0; i < 10_000; i++) audit('limited');
  audit('rejected');
  expect(emit).toHaveBeenCalledTimes(1);
  now += 60_000;
  audit('rejected');
  expect(emit).toHaveBeenLastCalledWith({ rejected: 2, limited: 10_000 });
  expect(emit).toHaveBeenCalledTimes(2);
});
