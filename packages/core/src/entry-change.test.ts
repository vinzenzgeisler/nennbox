import { describe, expect, it } from 'vitest';
import { checkChange } from './entry-change.js';

describe('health erasure validation', () => {
  it.each(['required', 'hidden', 'optional'] as const)(
    'allows clearing health data with state %s',
    (state) => {
      expect(checkChange('bloodGroup', null, () => state)).toEqual({
        ok: true,
        value: null,
      });
      expect(
        checkChange(
          'emergencyContact',
          { name: null, phone: null },
          () => state,
        ),
      ).toEqual({ ok: true, value: { name: null, phone: null } });
    },
  );
  it('still refuses new hidden health values, incomplete contacts, and clearing required ordinary fields', () => {
    expect(checkChange('bloodGroup', 'A+', () => 'hidden')).toEqual({
      ok: false,
      reason: 'hidden',
    });
    expect(
      checkChange(
        'emergencyContact',
        { name: null, phone: '123' },
        () => 'hidden',
      ),
    ).toEqual({ ok: false, reason: 'invalid' });
    expect(checkChange('phone', null, () => 'required')).toEqual({
      ok: false,
      reason: 'required',
    });
    expect(checkChange('firstName', '', () => null)).toMatchObject({
      ok: false,
    });
  });
});
