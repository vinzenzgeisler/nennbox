import { describe, expect, it } from 'vitest';
import {
  RegistrationFormConfigPatchSchema,
  RegistrationFormConfigSchema,
  changeRightKeys,
  defaultFieldChangeRight,
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
} from './index.js';

describe('field change rights', () => {
  it('defaults: name locked, phone free, vehicle with approval', () => {
    expect(defaultFieldChangeRight('firstName')).toBe('locked');
    expect(defaultFieldChangeRight('lastName')).toBe('locked');
    expect(defaultFieldChangeRight('dateOfBirth')).toBe('locked');
    expect(defaultFieldChangeRight('phone')).toBe('free');
    expect(defaultFieldChangeRight('make')).toBe('approval');
    expect(defaultFieldChangeRight('licenseNumber')).toBe('approval');
    expect(Object.keys(defaultRegistrationFormConfig.changeRights)).toEqual([
      ...changeRightKeys,
    ]);
  });

  it('gives a stored configuration from before this feature the defaults', () => {
    const stored: Record<string, unknown> = {
      ...defaultRegistrationFormConfig,
    };
    delete stored.changeRights;
    const parsed = RegistrationFormConfigSchema.parse(stored);
    expect(parsed.changeRights).toEqual(
      defaultRegistrationFormConfig.changeRights,
    );
  });

  it('keeps unnamed keys at their default when a stored value names only some', () => {
    const parsed = RegistrationFormConfigSchema.parse({
      ...defaultRegistrationFormConfig,
      changeRights: { phone: 'locked' },
    });
    expect(parsed.changeRights.phone).toBe('locked');
    expect(parsed.changeRights.make).toBe('approval');
  });

  it('rejects unknown keys and unknown rights', () => {
    expect(
      RegistrationFormConfigPatchSchema.safeParse({
        changeRights: { password: 'free' },
      }).success,
    ).toBe(false);
    expect(
      RegistrationFormConfigPatchSchema.safeParse({
        changeRights: { phone: 'maybe' },
      }).success,
    ).toBe(false);
  });

  it('lets an event override single fields and inherit the rest', () => {
    const base = RegistrationFormConfigSchema.parse({
      ...defaultRegistrationFormConfig,
      changeRights: {
        ...defaultRegistrationFormConfig.changeRights,
        city: 'approval',
      },
    });
    const merged = mergeRegistrationFormConfig(base, {
      changeRights: { phone: 'locked' },
    });
    expect(merged.changeRights.phone).toBe('locked');
    expect(merged.changeRights.city).toBe('approval');
  });
});
